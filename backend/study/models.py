from django.db import models
from django.utils import timezone


class Deck(models.Model):
    title = models.CharField(max_length=200)
    include_mc = models.BooleanField(default=True)
    include_fill = models.BooleanField(default=True)
    guide = models.TextField(blank=True, default="")  # Markdown study guide
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self) -> str:
        return self.title


class Source(models.Model):
    KINDS = [
        ("notes", "Notes"),
        ("slides", "Slides"),
        ("transcript", "Transcript"),
        ("reading", "Reading"),
    ]
    deck = models.ForeignKey(Deck, related_name="sources", on_delete=models.CASCADE)
    name = models.CharField(max_length=255)
    kind = models.CharField(max_length=20, choices=KINDS, default="notes")
    text = models.TextField()

    def __str__(self) -> str:
        return self.name


class ExtractedPoint(models.Model):
    """One piece of the source material and the decision about it."""

    CATEGORIES = [
        ("", "Kept"),
        ("not_on_exam", "Instructor said it isn't on the exam"),
        ("tangent", "Tangent or story"),
        ("logistics", "Course logistics"),
        ("duplicate", "Repeated elsewhere"),
        ("filler", "Filler"),
    ]
    deck = models.ForeignKey(Deck, related_name="points", on_delete=models.CASCADE)
    kept = models.BooleanField()
    point = models.TextField(blank=True)
    excerpt = models.TextField(blank=True)
    source_name = models.CharField(max_length=255, blank=True)
    topic = models.CharField(max_length=120, blank=True)
    reason = models.TextField(blank=True)
    category = models.CharField(max_length=20, choices=CATEGORIES, blank=True)
    order = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["order"]


class Question(models.Model):
    KINDS = [("mc", "Multiple choice"), ("fill", "Fill in the blank")]
    deck = models.ForeignKey(Deck, related_name="questions", on_delete=models.CASCADE)
    kind = models.CharField(max_length=4, choices=KINDS)
    prompt = models.TextField()
    choices = models.JSONField(default=list, blank=True)
    answer = models.TextField()
    accepted_answers = models.JSONField(default=list, blank=True)
    explanation = models.TextField(blank=True)
    topic = models.CharField(max_length=120, blank=True)
    points = models.ManyToManyField(ExtractedPoint, blank=True, related_name="questions")
    order = models.PositiveIntegerField(default=0)
    times_seen = models.PositiveIntegerField(default=0)
    times_correct = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["order"]


class Progress(models.Model):
    """Study totals for the whole install (pk=1). Unlocks are based on total_correct."""

    kibble_total = models.PositiveIntegerField(default=0)
    streak = models.PositiveIntegerField(default=0)
    best_streak = models.PositiveIntegerField(default=0)
    total_correct = models.PositiveIntegerField(default=0)
    total_wrong = models.PositiveIntegerField(default=0)
    active_cat = models.CharField(max_length=20, default="nimbus")
    # Earned by right answers while the cat being fed is full; spent on head pats and the like.
    pets_banked = models.PositiveIntegerField(default=0)

    @classmethod
    def load(cls) -> "Progress":
        obj, _ = cls.objects.get_or_create(pk=1)
        return obj


class Cat(models.Model):
    """One unlocked cat. Which cats exist, and when they unlock, lives in cat.BREEDS."""

    key = models.CharField(max_length=20, unique=True)
    name = models.CharField(max_length=40)
    fullness = models.FloatField(default=50.0)
    kibble_eaten = models.PositiveIntegerField(default=0)
    happiness = models.FloatField(default=50.0)
    # When happiness was last written; it wears off from here.
    happy_at = models.DateTimeField(default=timezone.now)
    pets = models.PositiveIntegerField(default=0)
    # When fullness was last written; hunger builds from here.
    updated_at = models.DateTimeField(default=timezone.now)
