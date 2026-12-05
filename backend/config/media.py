import mimetypes
import os
import re

from django.http import FileResponse, Http404, HttpResponse, StreamingHttpResponse
from django.utils._os import safe_join


RANGE_PATTERN = re.compile(r"bytes=(\d*)-(\d*)$")
CHUNK_SIZE = 1024 * 1024


def serve_media(request, path, document_root):
    try:
        file_path = safe_join(document_root, path)
    except ValueError as exc:
        raise Http404 from exc

    if not os.path.isfile(file_path):
        raise Http404

    file_size = os.path.getsize(file_path)
    content_type = mimetypes.guess_type(file_path)[0] or "application/octet-stream"
    range_header = request.headers.get("Range")
    range_match = RANGE_PATTERN.fullmatch(range_header or "")

    if not range_match:
        response = FileResponse(open(file_path, "rb"), content_type=content_type)
        response["Content-Length"] = str(file_size)
        response["Accept-Ranges"] = "bytes"
        response["Content-Disposition"] = f'inline; filename="{os.path.basename(file_path)}"'
        return response

    start_text, end_text = range_match.groups()
    if not start_text and not end_text:
        return HttpResponse(status=416)

    if start_text:
        start = int(start_text)
        end = int(end_text) if end_text else file_size - 1
    else:
        suffix_length = int(end_text)
        start = max(file_size - suffix_length, 0)
        end = file_size - 1

    if start >= file_size or start > end:
        response = HttpResponse(status=416)
        response["Content-Range"] = f"bytes */{file_size}"
        return response

    end = min(end, file_size - 1)
    length = end - start + 1

    def read_range():
        with open(file_path, "rb") as media_file:
            media_file.seek(start)
            remaining = length
            while remaining:
                chunk = media_file.read(min(CHUNK_SIZE, remaining))
                if not chunk:
                    break
                remaining -= len(chunk)
                yield chunk

    if request.method == "HEAD":
        response = HttpResponse(status=206)
    else:
        response = StreamingHttpResponse(read_range(), status=206, content_type=content_type)
    response["Accept-Ranges"] = "bytes"
    response["Content-Length"] = str(length)
    response["Content-Range"] = f"bytes {start}-{end}/{file_size}"
    response["Content-Disposition"] = f'inline; filename="{os.path.basename(file_path)}"'
    return response
