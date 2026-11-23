from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("submissions", "0001_initial")]
    operations = [
        migrations.AddField(
            model_name="submissionidempotency",
            name="request_hash",
            field=models.CharField(default="", max_length=64),
            preserve_default=False,
        ),
    ]
