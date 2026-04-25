from django.db import migrations, models


def forwards_normalize_status_and_payload(apps, schema_editor):
    PaymentTransaction = apps.get_model("payments", "PaymentTransaction")

    for tx in PaymentTransaction.objects.all().iterator():
        updates = []

        current_status = (tx.status or "").strip().lower()
        if current_status == "success":
            tx.status = "SUCCESS"
            updates.append("status")
        elif current_status == "failed":
            tx.status = "FAILED"
            updates.append("status")
        else:
            tx.status = "PENDING"
            updates.append("status")

        if not tx.raw_payload:
            tx.raw_payload = tx.callback_payload or {}
            updates.append("raw_payload")

        if not tx.transaction_id and tx.checkout_request_id:
            tx.transaction_id = tx.checkout_request_id
            updates.append("transaction_id")

        if updates:
            tx.save(update_fields=updates)


def backwards_normalize_status(apps, schema_editor):
    PaymentTransaction = apps.get_model("payments", "PaymentTransaction")

    for tx in PaymentTransaction.objects.all().iterator():
        updates = []

        current_status = (tx.status or "").strip().upper()
        if current_status == "SUCCESS":
            tx.status = "success"
            updates.append("status")
        elif current_status == "FAILED":
            tx.status = "failed"
            updates.append("status")
        else:
            tx.status = "pending"
            updates.append("status")

        if updates:
            tx.save(update_fields=updates)


class Migration(migrations.Migration):

    dependencies = [
        ("payments", "0004_alter_paymenttransaction_provider_default"),
    ]

    operations = [
        migrations.AddField(
            model_name="paymenttransaction",
            name="transaction_id",
            field=models.CharField(
                blank=True,
                db_index=True,
                max_length=120,
                null=True,
                unique=True,
            ),
        ),
        migrations.AddField(
            model_name="paymenttransaction",
            name="raw_payload",
            field=models.JSONField(blank=True, default=dict),
        ),
        migrations.AddField(
            model_name="paymenttransaction",
            name="updated_at",
            field=models.DateTimeField(auto_now=True, null=True),
            preserve_default=False,
        ),
        migrations.AlterField(
            model_name="paymenttransaction",
            name="status",
            field=models.CharField(
                choices=[
                    ("PENDING", "Pending"),
                    ("SUCCESS", "Success"),
                    ("FAILED", "Failed"),
                ],
                default="PENDING",
                max_length=20,
            ),
        ),
        migrations.RunPython(
            forwards_normalize_status_and_payload,
            backwards_normalize_status,
        ),
    ]
