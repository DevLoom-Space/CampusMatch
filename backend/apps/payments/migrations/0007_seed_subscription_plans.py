from django.db import migrations


def seed_subscription_plans(apps, schema_editor):
    SubscriptionPlan = apps.get_model("payments", "SubscriptionPlan")

    plans = [
        {
            "code": "3d",
            "name": "3 Days",
            "amount": 79,
            "duration_days": 3,
            "is_active": True,
        },
        {
            "code": "7d",
            "name": "7 Days",
            "amount": 149,
            "duration_days": 7,
            "is_active": True,
        },
        {
            "code": "30d",
            "name": "30 Days",
            "amount": 499,
            "duration_days": 30,
            "is_active": True,
        },
    ]

    for plan_data in plans:
        SubscriptionPlan.objects.update_or_create(
            code=plan_data["code"],
            defaults=plan_data,
        )


def unseed_subscription_plans(apps, schema_editor):
    SubscriptionPlan = apps.get_model("payments", "SubscriptionPlan")
    SubscriptionPlan.objects.filter(code__in=["3d", "7d", "30d"]).delete()


class Migration(migrations.Migration):

    dependencies = [
        ("payments", "0006_alter_paymenttransaction_updated_at"),
    ]

    operations = [
        migrations.RunPython(seed_subscription_plans, unseed_subscription_plans),
    ]
