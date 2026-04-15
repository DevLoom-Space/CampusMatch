# Generated for Daraja/M-Pesa checkout support

import uuid

from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("payments", "0002_subscriptionplan_paymenttransaction"),
    ]

    operations = [
        migrations.AlterField(
            model_name="paymenttransaction",
            name="provider",
            field=models.CharField(default="daraja", max_length=30),
        ),
        migrations.AddField(
            model_name="paymenttransaction",
            name="callback_payload",
            field=models.JSONField(blank=True, default=dict),
        ),
        migrations.AddField(
            model_name="paymenttransaction",
            name="checkout_request_id",
            field=models.CharField(blank=True, max_length=100, null=True),
        ),
        migrations.AddField(
            model_name="paymenttransaction",
            name="merchant_request_id",
            field=models.CharField(blank=True, max_length=100, null=True),
        ),
        migrations.AddField(
            model_name="paymenttransaction",
            name="mpesa_receipt_number",
            field=models.CharField(blank=True, max_length=100, null=True),
        ),
        migrations.AddField(
            model_name="paymenttransaction",
            name="phone_number",
            field=models.CharField(blank=True, max_length=20, null=True),
        ),
    ]
