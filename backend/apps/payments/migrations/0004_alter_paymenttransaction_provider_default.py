from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("payments", "0003_daraja_payment_fields"),
    ]

    operations = [
        migrations.AlterField(
            model_name="paymenttransaction",
            name="provider",
            field=models.CharField(default="intasend", max_length=30),
        ),
    ]
