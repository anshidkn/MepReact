"""Run with `manage.py shell -c "exec(open(path).read())"` on an isolated test DB only."""

import os

if os.getenv("MEP_ENVIRONMENT") != "test" or not os.getenv("DATABASE_URL", "").endswith(".tmp-cms-test.sqlite3"):
    raise RuntimeError("CMS mutation test requires the disposable SQLite test database")

from django.contrib.auth.models import User
from django.test import Client
from content.lifecycle import publish
from content.models import PageSection
from projects.models import Project, ProjectGalleryItem, ProjectScopeItem
from services.models import ServiceOffering


actor = User.objects.get(username="disposable-cms-qa")
client = Client(HTTP_HOST="127.0.0.1")
old = client.get("/api/v1/public/pages/home").json()
old_release = old["meta"]["releaseId"]
assert old["data"]["sections"][0]["content"]["heading"]["segments"][0]["text"] == "Transforming Spaces with Reliable,"

home = PageSection.objects.get(page__key="home", key="hero")
home.content_json["heading"]["segments"][0]["text"] = "Disposable published heading"
home.save()
cards = PageSection.objects.get(page__key="home", key="core_services")
content = cards.content_json
content["cards"][0], content["cards"][1] = content["cards"][1], content["cards"][0]
content["cards"][0]["order"], content["cards"][1]["order"] = 0, 1
cards.content_json = content
cards.save()

contact = PageSection.objects.get(page__key="contact", key="send_message")
contact.content_json["body"] = "Published contact editorial copy."
contact.content_json["formCopy"]["fields"]["firstName"]["label"] = "Published contact name"
contact.content_json["formCopy"]["fields"]["firstName"]["placeholder"] = "Contact name placeholder"
contact.content_json["formCopy"]["fields"]["firstName"]["helpText"] = "Name help text"
contact.content_json["formCopy"]["submitButtonLabel"] = "Send published message"
contact.save()

careers = PageSection.objects.get(page__key="careers", key="submit_resume")
careers.content_json["formCopy"]["fields"]["resume"]["placeholder"] = "Choose published resume"
careers.content_json["formCopy"]["browseButtonLabel"] = "Browse published files"
careers.content_json["formCopy"]["submitButtonLabel"] = "Send published resume"
careers.save()

offers = list(ServiceOffering.objects.filter(service__slug="mechanical").order_by("position")[:2])
ServiceOffering.objects.filter(pk=offers[0].pk).update(position=100)
ServiceOffering.objects.filter(pk=offers[1].pk).update(position=offers[0].position)
ServiceOffering.objects.filter(pk=offers[0].pk).update(position=offers[1].position)

project = Project.objects.get(slug="luxury-residential-villa-dubai")
scope = list(ProjectScopeItem.objects.filter(group__project=project).order_by("group__position", "position")[:2])
ProjectScopeItem.objects.filter(pk=scope[0].pk).update(position=100)
ProjectScopeItem.objects.filter(pk=scope[1].pk).update(position=scope[0].position)
ProjectScopeItem.objects.filter(pk=scope[0].pk).update(position=scope[1].position)
gallery = list(ProjectGalleryItem.objects.filter(project=project).order_by("position")[:2])
ProjectGalleryItem.objects.filter(pk=gallery[0].pk).update(position=100)
ProjectGalleryItem.objects.filter(pk=gallery[1].pk).update(position=gallery[0].position)
ProjectGalleryItem.objects.filter(pk=gallery[0].pk).update(position=gallery[1].position)

for key in ("pages:home", "pages:contact", "pages:careers", "services:mechanical", "projects:luxury-residential-villa-dubai"):
    latest = publish(key, actor)

assert client.get("/api/v1/public/pages/home", {"release": old_release}).json()["data"]["sections"][0]["content"]["heading"]["segments"][0]["text"] == "Transforming Spaces with Reliable,"
assert client.get("/api/v1/public/pages/home").json()["data"]["sections"][0]["content"]["heading"]["segments"][0]["text"] == "Disposable published heading"
print(f"Disposable published release {latest.id}; old pinned release {old_release}")
