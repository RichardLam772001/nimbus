from django.urls import path

from . import views

urlpatterns = [
    path("health", views.HealthView.as_view()),
    path("cats", views.CatListView.as_view()),
    path("cats/<slug:key>", views.CatDetailView.as_view()),
    path("cats/<slug:key>/feed-next", views.FeedNextView.as_view()),
    path("cats/<slug:key>/pet", views.PetView.as_view()),
    path("decks", views.DeckListView.as_view()),
    path("decks/prompt", views.DeckPromptView.as_view()),
    path("decks/import", views.DeckImportView.as_view()),
    path("decks/<int:pk>", views.DeckDetailView.as_view()),
    path("decks/<int:pk>/guide", views.GuideView.as_view()),
    path("decks/<int:pk>/guide/prompt", views.GuidePromptView.as_view()),
    path("decks/<int:pk>/questions", views.MoreQuestionsView.as_view()),
    path("decks/<int:pk>/questions/prompt", views.MoreQuestionsPromptView.as_view()),
    path("questions/<int:pk>/answer", views.AnswerView.as_view()),
]
