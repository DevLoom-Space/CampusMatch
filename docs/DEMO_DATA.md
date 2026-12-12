# CampusMatch demo data

The `seed_demo_data` management command creates 100 clearly marked fictional
profiles, downloads distinct adult synthetic portraits, and grants the
`6452.2024@students.ku.ac.ke` test account the existing active `30d` plan
entitlement. It does not create payment transactions or claim email, campus, or
identity verification. Newly created accounts have unusable passwords.

## Campus records

The separate `seed_demo_campuses` command creates the ten demo campuses using
the names and short codes in the existing KENET catalogue. New records are
active and have an empty `domains` list, so this command does not enable campus
email verification. It never updates existing campus records: inactive
records, short-code/name conflicts, and matching names under another code are
reported and left unchanged. Re-running the command is safe.

Run locally before seeding demo profiles if there are no active campuses:

```powershell
Set-Location 'C:\Users\DevLoom\Desktop\campusmatch\backend'
python manage.py seed_demo_campuses
```

Run on Railway only when intentionally populating its database, and replace
`backend-service-name` with the deployed backend service:

```powershell
Set-Location 'C:\Users\DevLoom\Desktop\campusmatch'
railway ssh --service 'backend-service-name' --environment production -- python manage.py seed_demo_campuses
```

The command is not part of deployment or release hooks. It only creates campus
rows; it does not seed users or modify email verification, discovery, or
matching behavior.

Portraits come from the pinned
[Serenity Synthetic Photo Dataset](https://huggingface.co/datasets/anthonyoffire/SerenitySyntheticPhotoDataset),
released under CC0 1.0. The source tags are checked to use adult portraits and
match the profile gender; image format, dimensions, size, and content hashes
are verified before database rows are written. A failed or incomplete download
aborts before changing accounts. Seeded bios identify the accounts as fictional
demos.

## Local use

From PowerShell:

```powershell
Set-Location 'C:\Users\DevLoom\Desktop\campusmatch\backend'
python manage.py migrate
python manage.py seed_demo_data
```

Add incoming demo likes to the premium test account so swiping right on one
creates a real match through the existing endpoint:

```powershell
python manage.py seed_demo_data --prepare-matching
```

The command is idempotent for demo users and does not change an existing
premium test account's password or profile. It uses the active `30d`
`SubscriptionPlan` when granting an inactive/expired entitlement. Existing
active premium access and its expiry are preserved. Premium access uses the
same `is_premium` and `subscription_ends_at` fields as the application's
premium checks.

If the premium account must be created, it receives an unusable password and
remains unverified. Set up login and complete any required verification through
the normal account workflow; no credential is generated or printed by this
command.

## Media storage and Railway

The project currently uses Django's local filesystem storage:
`MEDIA_URL=/media/` and `MEDIA_ROOT=backend/media` by default, with no object
storage backend or Railway volume configuration in the repository. This does
not establish that a volume exists in the deployed Railway service. Treat
production media as non-persistent until a Railway volume is attached and
verified.

The `MEDIA_ROOT` setting can be overridden. Before production seeding, attach a
Railway volume, set `MEDIA_ROOT` to its mount path (for example `/data`), and
confirm that the service sees that path as a mount. The full seeder refuses to
run in Railway unless an explicit `MEDIA_ROOT` is configured on a mounted
volume. Without persistent storage, profile images may disappear after a
redeploy even though their database URLs remain.

Do not add this command to a deployment or release hook. After attaching and
verifying media storage, run it manually from PowerShell. Ensure Railway CLI
is linked to the backend service, or replace `backend-service-name` with its
actual service name:

```powershell
Set-Location 'C:\Users\DevLoom\Desktop\campusmatch'
railway ssh --service 'backend-service-name' --environment production -- python manage.py seed_demo_data
```

The explicit matching setup is:

```powershell
railway ssh --service 'backend-service-name' --environment production -- python manage.py seed_demo_data --prepare-matching
```

This runs in the deployed service, so it uses the Railway PostgreSQL settings
and mounted media volume. Railway SSH requires a registered SSH key; see the
[Railway CLI SSH documentation](https://docs.railway.com/cli/ssh).

## Verification and cleanup

To confirm all demo profiles are eligible, authenticate a normal test account,
request `/api/discovery/feed/?page_size=50&page=1` and `page=2`, and confirm
the combined result count includes all 100 seeded users. The seeder keeps
profiles active and visible, fills discovery-required name/major/year/photo
fields, and leaves verification flags false.

To inspect premium access, check that the target user's `is_premium` is true
and `subscription_ends_at` is in the future. The API's premium checks require
both values. Re-grant the entitlement without reseeding profiles using:

```powershell
python manage.py seed_demo_data --premium-only
```

Revoke only this test account's premium entitlement with:

```powershell
python manage.py seed_demo_data --revoke-premium
```

Remove only this command's marked demo accounts and unreferenced portrait files
with:

```powershell
python manage.py seed_demo_data --remove-demo-data
```

This cleanup does not delete the premium test account or accounts from other
seeders. Related rows owned by demo accounts are removed through the existing
foreign-key behavior.
