"""Pruebas del onboarding descartable y detección de estado vacío."""

from types import SimpleNamespace

import pytest

from sgc_orgchart.domain import DEFAULT_ORG_DATA, OrgNode
from sgc_orgchart.ui import onboarding


class _FailingStorage:
    def get(self, key: str, default: object = None) -> object:
        raise RuntimeError("storage no disponible")

    def __setitem__(self, key: str, value: object) -> None:
        raise RuntimeError("storage no disponible")


def test_get_onboarding_dismissed_fallbacks(monkeypatch: pytest.MonkeyPatch) -> None:
    user_store = {"sgc_onboarding_dismissed": True}
    client_store: dict[str, object] = {}
    fake_app = SimpleNamespace(
        storage=SimpleNamespace(user=user_store, client=client_store)
    )
    monkeypatch.setattr(onboarding, "app", fake_app)
    assert onboarding.get_onboarding_dismissed() is True

    failing_app = SimpleNamespace(
        storage=SimpleNamespace(user=_FailingStorage(), client={"sgc_onboarding_dismissed": True})
    )
    monkeypatch.setattr(onboarding, "app", failing_app)
    assert onboarding.get_onboarding_dismissed() is True

    both_failing = SimpleNamespace(
        storage=SimpleNamespace(user=_FailingStorage(), client=_FailingStorage())
    )
    monkeypatch.setattr(onboarding, "app", both_failing)
    assert onboarding.get_onboarding_dismissed() is False


def test_set_onboarding_dismissed_fallbacks(monkeypatch: pytest.MonkeyPatch) -> None:
    user_store: dict[str, object] = {}
    client_store: dict[str, object] = {}
    fake_app = SimpleNamespace(storage=SimpleNamespace(user=user_store, client=client_store))
    monkeypatch.setattr(onboarding, "app", fake_app)
    onboarding.set_onboarding_dismissed()
    assert user_store[onboarding.ONBOARDING_STORAGE_KEY] is True
    assert client_store[onboarding.ONBOARDING_STORAGE_KEY] is True

    user_store.clear()
    client_store.clear()
    partial = SimpleNamespace(
        storage=SimpleNamespace(user=_FailingStorage(), client=client_store)
    )
    monkeypatch.setattr(onboarding, "app", partial)
    onboarding.set_onboarding_dismissed()
    assert client_store[onboarding.ONBOARDING_STORAGE_KEY] is True

    both_failing = SimpleNamespace(
        storage=SimpleNamespace(user=_FailingStorage(), client=_FailingStorage())
    )
    monkeypatch.setattr(onboarding, "app", both_failing)
    onboarding.set_onboarding_dismissed()


def test_is_empty_tree_and_render_skipped_when_dismissed(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    leaf = OrgNode.model_validate(
        {"id": "leaf", "title": "ÚNICO", "style": "soft", "type": "line", "children": []}
    )
    assert onboarding.is_empty_tree(leaf) is True
    assert onboarding.is_empty_tree(DEFAULT_ORG_DATA) is False

    monkeypatch.setattr(onboarding, "get_onboarding_dismissed", lambda: True)
    assert onboarding.render_onboarding_card() is None
