"""Public editorial fields keyed by the existing Phoenix question and record-need IDs."""
import json
from pathlib import Path

PUBLIC_FIELDS = {'label', 'title', 'status', 'known', 'unknown', 'needed', 'related'}


def load_cards(root: Path):
    cards = json.loads((root / '_data/phoenix_question_cards.json').read_text())
    labels = set()
    for key, card in cards.items():
        if set(card) != PUBLIC_FIELDS or not all(isinstance(card[k], str) and card[k] for k in PUBLIC_FIELDS - {'related'}):
            raise ValueError(f'Invalid public question fields for {key}')
        if card['label'] in labels or card['label'] in cards:
            raise ValueError(f'Duplicate public question label for {key}')
        if card['related'] is not None and card['related'] not in cards:
            raise ValueError(f'Unresolved related question for {key}')
        labels.add(card['label'])
    return cards
