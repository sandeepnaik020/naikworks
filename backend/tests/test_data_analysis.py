import io

import pytest

from backend.core.config import settings

SESSION = {"X-Session-ID": "9b2f4c1e-3a5d-4e6f-8a7b-1c2d3e4f5a6b"}
CSV = (
    "Order Date,Region,Revenue\n"
    + "\n".join(f"2024-{m:02d}-15,{r},{m * 10 + i}" for m in range(1, 13) for i, r in enumerate(["North", "South"]))
).encode()


@pytest.fixture
def storage(monkeypatch, tmp_path):
    monkeypatch.setattr(settings, "storage_dir", tmp_path / "generated")


def _upload(client, content=CSV, name="sales.csv"):
    return client.post("/api/v1/datasets", headers=SESSION, files={"file": (name, io.BytesIO(content), "text/csv")})


def test_upload_profiles_dataset(client, storage):
    response = _upload(client)
    assert response.status_code == 200
    body = response.json()
    assert body["row_count"] == 24
    names = {c["name"]: c for c in body["columns"]}
    assert names["Order Date"]["type"] == "DATE"
    assert set(names["Region"]["top_values"]) == {"North", "South"}
    assert body["suggestions"]


def test_rejects_unsupported_and_empty_files(client, storage):
    assert _upload(client, b"x", "notes.docx").status_code == 415
    assert _upload(client, b"a,b\n", "empty.csv").status_code == 422


def test_sandbox_blocks_writes_and_file_access(client, storage):
    from backend.services.data_analysis import dataset_path, run_query

    dataset_id = _upload(client).json()["id"]
    path = dataset_path(SESSION["X-Session-ID"], dataset_id)
    for sql in ["DELETE FROM data", "SELECT 1; SELECT 2", "SELECT * FROM read_csv('/etc/passwd')", "COPY data TO 'x.csv'", "ATTACH 'x.db'"]:
        with pytest.raises(Exception):
            run_query(path, sql)
    frame, truncated, _ = run_query(path, 'SELECT "Region", sum("Revenue") AS total FROM data GROUP BY 1 ORDER BY 1')
    assert list(frame["total"]) == [sum(m * 10 for m in range(1, 13)), sum(m * 10 + 1 for m in range(1, 13))]
    assert truncated is False


def test_ask_self_corrects_bad_sql_and_returns_chart(client, storage, monkeypatch):
    from backend.services import data_analysis

    dataset_id = _upload(client).json()["id"]
    plans = iter([
        {"sql": "SELECT nope FROM data", "chart": {"type": "none"}},
        {"sql": "SELECT date_trunc('month', \"Order Date\") AS period, sum(\"Revenue\") AS revenue FROM data GROUP BY 1 ORDER BY 1",
         "chart": {"type": "line", "x": "period", "y": ["revenue"], "forecast_periods": 3}, "plan": "monthly totals"},
    ])
    calls = {"verifier": 0}

    def fake_completion(system_prompt, user_prompt, max_tokens=1800, model=None):
        if system_prompt == data_analysis.ANALYST_SYSTEM:
            return next(plans)
        calls["verifier"] += 1
        assert "projection" in user_prompt
        return {"verdict": "pass", "answer": "Revenue rises every month.", "insights": ["Up 12x"]}

    monkeypatch.setattr(data_analysis, "json_completion", fake_completion)
    response = client.post(f"/api/v1/datasets/{dataset_id}/ask", headers=SESSION, json={"question": "monthly revenue trend, project 3 months"})
    assert response.status_code == 200
    body = response.json()
    assert body["verified"] is True and calls["verifier"] == 1
    assert body["row_count"] == 12
    assert any("failed" in step for step in body["steps"])
    chart = body["chart"]
    assert chart["type"] == "line" and len(chart["labels"]) == 15
    assert chart["labels"][-1] == "2025-03-01"
    assert chart["datasets"][1]["projected"] is True

    download = client.get(body["download_url"], headers=SESSION)
    assert download.status_code == 200 and download.text.startswith("period,revenue")
    other_workspace = client.get(body["download_url"], headers={"X-Session-ID": "00000000-0000-4000-8000-000000000000"})
    assert other_workspace.status_code == 404


def test_chart_pivots_long_format_into_series():
    import pandas as pd

    from backend.services.data_analysis import build_chart

    frame = pd.DataFrame({"month": ["2024-01", "2024-01", "2024-02", "2024-02"], "region": ["N", "S", "N", "S"], "revenue": [1, 2, 3, 4]})
    chart = build_chart(frame, {"type": "line", "x": "month", "y": ["revenue"]})
    assert chart["labels"] == ["2024-01", "2024-02"]
    assert {d["label"] for d in chart["datasets"]} == {"N", "S"}


def test_fact_check_flags_invented_numbers_but_accepts_rounding():
    import pandas as pd

    from backend.services.data_analysis import grounding_values, ungrounded_numbers

    frame = pd.DataFrame({"category": ["Grocery", "Toys", "Books"], "orders": [60274, 60243, 59518], "revenue": [4295083.59, 6698083.1, 2.9923]})
    allowed = grounding_values(frame, None)
    assert ungrounded_numbers("Grocery leads Toys by 756 orders.", allowed) == ["756"]
    assert ungrounded_numbers("Grocery has 60,274 orders; revenue rose from $4.3 million to $6.7 million; rating 2.99; top 5.", allowed) == []
    assert ungrounded_numbers("Total orders were 180,035.", allowed) == []  # column sum


def test_fact_check_precision_depends_on_how_number_is_written():
    from backend.services.data_analysis import ungrounded_numbers

    allowed = [1461359.09, 6698083.1]
    assert ungrounded_numbers("West peaked at 1,468,359.09.", allowed) == ["1,468,359.09"]  # one wrong digit
    assert ungrounded_numbers("West peaked at 1,461,359.09, about 1.46 million; total ~6.7 million.", allowed) == []
    assert ungrounded_numbers("Total was 6.8 million.", allowed) == ["6.8 million"]


def test_key_facts_rank_groups_from_all_rows():
    import pandas as pd

    from backend.services.data_analysis import key_facts

    frame = pd.DataFrame({"month": ["2024-01-01", "2024-01-01", "2024-02-01", "2024-02-01"], "Region": ["North", "South"] * 2, "revenue": [5, 9, 6, 8]})
    facts = " ".join(key_facts(frame))
    assert "Region by total revenue, highest first: South (17), North (11)" in facts
