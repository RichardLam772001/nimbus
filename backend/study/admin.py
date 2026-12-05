from django.contrib import admin

from .models import Cat, Deck, ExtractedPoint, Progress, Question, Source

admin.site.register([Deck, Source, ExtractedPoint, Question, Progress, Cat])
