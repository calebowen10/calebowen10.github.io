"""Fetch immutable source fixtures for independent and browser tests."""
import pathlib, re, urllib.request
root=pathlib.Path(__file__).resolve().parents[1]
revision=re.search(r'const SOURCE_REVISION = "([0-9a-f]{40})"',(root/"assets/harborview-report.js").read_text()).group(1)
base=f"https://raw.githubusercontent.com/calebowen10/water-capital-program-controls/{revision}/02_data/processed/"
dest=root/"tests/fixtures"
dest.mkdir(exist_ok=True)
for name in ("evm_project_status","evm_program_month","evm_project_month","schedule_reconciliation_final","phase4b_scenario_assumptions","wbs","synthetic_commitment_register"):
    with urllib.request.urlopen(base+name+".csv",timeout=30) as response:
        data=response.read(10_000_001)
    if len(data)>10_000_000: raise ValueError("Oversized source "+name)
    (dest/(name+".csv")).write_bytes(data)
print("Downloaded seven files from",revision)
