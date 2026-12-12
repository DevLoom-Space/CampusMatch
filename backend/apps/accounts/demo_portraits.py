from __future__ import annotations

import csv
import hashlib
import io
import random
import time
import zipfile
from dataclasses import dataclass

import requests
from PIL import Image, UnidentifiedImageError


DATASET_REVISION = "80fc36553dff30340b707389c6c964492ca24989"
DATASET_URL = (
    "https://huggingface.co/datasets/anthonyoffire/"
    "SerenitySyntheticPhotoDataset/resolve/"
    f"{DATASET_REVISION}/serenity_synth.zip?download=true"
)
DATASET_CARD_URL = (
    "https://huggingface.co/datasets/anthonyoffire/"
    "SerenitySyntheticPhotoDataset"
)
ARCHIVE_TAGS_PATH = "serenity/tags.csv"
ARCHIVE_IMAGES_PREFIX = "serenity/synth_images/"
RANGE_BLOCK_SIZE = 1024 * 1024
MAX_IMAGE_BYTES = 8 * 1024 * 1024
MIN_IMAGE_EDGE = 512
MAX_RETRIES = 3


class PortraitSourceError(RuntimeError):
    pass


@dataclass(frozen=True)
class SyntheticPortrait:
    gender: str
    content: bytes
    sha256: str
    source_name: str


class _RangeReader(io.RawIOBase):
    def __init__(self, url: str, size: int):
        super().__init__()
        self.url = url
        self.size = size
        self.position = 0
        self.session = requests.Session()
        self.blocks: dict[int, bytes] = {}

    def readable(self):
        return True

    def seekable(self):
        return True

    def tell(self):
        return self.position

    def seek(self, offset, whence=io.SEEK_SET):
        if whence == io.SEEK_SET:
            position = offset
        elif whence == io.SEEK_CUR:
            position = self.position + offset
        elif whence == io.SEEK_END:
            position = self.size + offset
        else:
            raise ValueError(f"Invalid whence value: {whence}")

        if position < 0:
            raise ValueError("Negative seek position")
        self.position = position
        return position

    def read(self, size=-1):
        available = max(0, self.size - self.position)
        if size is None or size < 0:
            size = available
        size = min(size, available)
        if not size:
            return b""

        start = self.position
        end = start + size
        chunks = []
        while start < end:
            block_number = start // RANGE_BLOCK_SIZE
            block_start = block_number * RANGE_BLOCK_SIZE
            block = self.blocks.get(block_number)
            if block is None:
                block = self._download_block(block_start)
                self.blocks[block_number] = block

            offset = start - block_start
            chunk_size = min(end - start, len(block) - offset)
            if chunk_size <= 0:
                raise PortraitSourceError("Portrait archive returned an empty range.")
            chunks.append(block[offset : offset + chunk_size])
            start += chunk_size

        self.position = end
        return b"".join(chunks)

    def _download_block(self, start: int) -> bytes:
        end = min(start + RANGE_BLOCK_SIZE, self.size) - 1
        expected_length = end - start + 1
        last_error = None

        for attempt in range(MAX_RETRIES):
            response = None
            try:
                response = self.session.get(
                    self.url,
                    headers={"Range": f"bytes={start}-{end}"},
                    stream=True,
                    timeout=(10, 60),
                )
                if response.status_code != 206:
                    status_code = response.status_code
                    if status_code in {429, 500, 502, 503, 504} and attempt + 1 < MAX_RETRIES:
                        time.sleep(0.5 * (2**attempt))
                        continue
                    raise PortraitSourceError(
                        f"Portrait source rejected a byte-range request "
                        f"(HTTP {status_code})."
                    )

                content_range = response.headers.get("Content-Range", "")
                if not content_range.startswith(f"bytes {start}-{end}/"):
                    raise PortraitSourceError(
                        "Portrait source returned an unexpected byte range."
                    )
                content = response.content
                if len(content) != expected_length:
                    raise PortraitSourceError(
                        "Portrait source returned an incomplete byte range."
                    )
                return content
            except requests.RequestException as exc:
                last_error = exc
                if attempt + 1 == MAX_RETRIES:
                    raise PortraitSourceError(
                        "Could not download a portrait range after three attempts."
                    ) from exc
                time.sleep(0.5 * (2**attempt))
            finally:
                if response is not None:
                    response.close()

        raise PortraitSourceError(
            "Could not download a portrait range."
        ) from last_error

    def close(self):
        self.session.close()
        super().close()


def _archive_size() -> int:
    response = None
    try:
        response = requests.head(
            DATASET_URL,
            allow_redirects=True,
            timeout=(10, 30),
        )
        response.raise_for_status()
        raw_size = response.headers.get("Content-Length") or response.headers.get(
            "X-Linked-Size"
        )
        if not raw_size:
            raise PortraitSourceError(
                "Portrait source did not report the archive size."
            )
        return int(raw_size)
    except requests.RequestException as exc:
        raise PortraitSourceError(
            f"Could not reach the CC0 portrait source: {DATASET_CARD_URL}"
        ) from exc
    except ValueError as exc:
        raise PortraitSourceError(
            "Portrait source reported an invalid archive size."
        ) from exc
    finally:
        if response is not None:
            response.close()


def _read_candidates(archive: zipfile.ZipFile):
    try:
        tags_file = archive.open(ARCHIVE_TAGS_PATH)
    except KeyError as exc:
        raise PortraitSourceError(
            "Portrait source is missing its demographic tags file."
        ) from exc

    candidates = {"male": [], "female": []}
    with tags_file, io.TextIOWrapper(tags_file, encoding="utf-8-sig") as text_file:
        reader = csv.DictReader(text_file)
        required_columns = {"file_name", "age", "gender", "ethnicity"}
        if not reader.fieldnames or not required_columns.issubset(reader.fieldnames):
            raise PortraitSourceError(
                "Portrait source demographic tags have an unexpected format."
            )

        for row in reader:
            file_name = row["file_name"]
            if not file_name or file_name != file_name.rsplit("/", 1)[-1]:
                continue
            if not file_name.lower().endswith(".jpg"):
                continue
            try:
                age = int(row["age"])
            except (TypeError, ValueError):
                continue
            if not 18 <= age <= 35:
                continue

            gender = row["gender"].strip().lower()
            if gender in candidates:
                candidates[gender].append(file_name)

    return candidates


def _validate_portrait(content: bytes) -> bool:
    if not content or len(content) > MAX_IMAGE_BYTES:
        return False
    try:
        with Image.open(io.BytesIO(content)) as image:
            if image.format != "JPEG" or min(image.size) < MIN_IMAGE_EDGE:
                return False
            image.verify()
    except (UnidentifiedImageError, OSError, ValueError):
        return False
    return True


def download_synthetic_portraits(
    counts_by_gender: dict[str, int],
) -> dict[str, list[SyntheticPortrait]]:
    requested = {
        gender: int(counts_by_gender.get(gender, 0))
        for gender in ("male", "female")
    }
    if any(count < 0 for count in requested.values()):
        raise PortraitSourceError("Portrait counts cannot be negative.")
    if sum(requested.values()) == 0:
        return {"male": [], "female": []}

    reader = _RangeReader(DATASET_URL, _archive_size())
    try:
        with zipfile.ZipFile(reader) as archive:
            candidates = _read_candidates(archive)
            selected = {"male": [], "female": []}
            used_hashes = set()

            for gender in ("male", "female"):
                random.Random(20261212 + (gender == "female")).shuffle(
                    candidates[gender]
                )
                for source_name in candidates[gender]:
                    if len(selected[gender]) == requested[gender]:
                        break
                    archive_path = f"{ARCHIVE_IMAGES_PREFIX}{source_name}"
                    try:
                        info = archive.getinfo(archive_path)
                    except KeyError as exc:
                        raise PortraitSourceError(
                            f"Portrait source is missing {source_name}."
                        ) from exc
                    if info.file_size > MAX_IMAGE_BYTES:
                        continue

                    try:
                        content = archive.read(info)
                    except (OSError, zipfile.BadZipFile) as exc:
                        raise PortraitSourceError(
                            f"Could not read portrait {source_name} from the source archive."
                        ) from exc
                    if not _validate_portrait(content):
                        continue

                    digest = hashlib.sha256(content).hexdigest()
                    if digest in used_hashes:
                        continue
                    used_hashes.add(digest)
                    selected[gender].append(
                        SyntheticPortrait(
                            gender=gender,
                            content=content,
                            sha256=digest,
                            source_name=source_name,
                        )
                    )

            shortfalls = {
                gender: requested[gender] - len(selected[gender])
                for gender in requested
                if len(selected[gender]) < requested[gender]
            }
            if shortfalls:
                detail = ", ".join(
                    f"{gender}: {missing} missing"
                    for gender, missing in shortfalls.items()
                )
                raise PortraitSourceError(
                    f"Portrait source did not provide enough unique adult images "
                    f"({detail})."
                )
            return selected
    except zipfile.BadZipFile as exc:
        raise PortraitSourceError(
            "The CC0 portrait source returned an invalid archive."
        ) from exc
    finally:
        reader.close()
