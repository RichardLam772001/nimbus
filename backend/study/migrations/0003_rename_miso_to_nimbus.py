from django.db import migrations, models


def forwards(apps, schema_editor):
    Cat = apps.get_model("study", "Cat")
    Progress = apps.get_model("study", "Progress")
    for cat in Cat.objects.filter(key="miso"):
        cat.key = "nimbus"
        if cat.name == "Miso":
            cat.name = "Nimbus"
        cat.save()
    Progress.objects.filter(active_cat="miso").update(active_cat="nimbus")


def backwards(apps, schema_editor):
    Cat = apps.get_model("study", "Cat")
    Progress = apps.get_model("study", "Progress")
    for cat in Cat.objects.filter(key="nimbus"):
        cat.key = "miso"
        if cat.name == "Nimbus":
            cat.name = "Miso"
        cat.save()
    Progress.objects.filter(active_cat="nimbus").update(active_cat="miso")


class Migration(migrations.Migration):
    dependencies = [("study", "0002_cats")]

    operations = [
        migrations.AlterField(
            model_name="progress",
            name="active_cat",
            field=models.CharField(default="nimbus", max_length=20),
        ),
        migrations.RunPython(forwards, backwards),
    ]
