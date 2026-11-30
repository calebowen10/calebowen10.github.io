#!/usr/bin/env python3
"""Read-only audit of the public synthetic Harborview reporting datasets."""
import csv
import io
import math
import os
from datetime import date
from pathlib import Path
import unittest
from urllib.request import urlopen

BASE = "https://raw.githubusercontent.com/calebowen10/water-capital-program-controls/c037550bebe0ed9268a248d2f6b15e6b0abb5841/02_data/processed/"
FILES = ["evm_project_status", "evm_program_month", "evm_project_month",
         "schedule_reconciliation_final", "phase4b_scenario_assumptions",
         "wbs", "synthetic_commitment_register"]

def load(name):
    fixture = os.environ.get("HARBORVIEW_FIXTURES")
    if fixture:
        with (Path(fixture) / (name + ".csv")).open("rb") as f:
            raw = f.read(10_000_001)
    else:
        with urlopen(BASE + name + ".csv", timeout=30) as response:
            raw = response.read(10_000_001)
    if len(raw) > 10_000_000:
        raise ValueError("CSV exceeds size limit")
    reader = csv.DictReader(io.StringIO(raw.decode("utf-8-sig")))
    rows = list(reader)
    if not rows or any(None in r or None in r.values() for r in rows):
        raise ValueError("Empty or malformed CSV: " + name)
    return rows

class Audit(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.status, cls.monthly, cls.detail, cls.schedule, cls.scenario, cls.wbs, cls.commitments = [load(n) for n in FILES]
        programs = [r for r in cls.status if r["Project_ID"] == "PROGRAM"]
        if len(programs) != 1:
            raise ValueError("Expected one program row")
        cls.program = programs[0]
        cls.projects = [r for r in cls.status if r["Project_ID"] != "PROGRAM"]

    def near(self, a, b, tolerance=.15):
        self.assertTrue(math.isfinite(a) and math.isfinite(b))
        self.assertLessEqual(abs(a-b), tolerance)

    def test_status_and_rollups(self):
        keys = ("BAC_USD","PV_USD","EV_USD","AC_USD","CV_USD","SV_USD","EAC_USD","ETC_USD","VAC_USD")
        self.assertEqual(len({r["Project_ID"] for r in self.projects}), len(self.projects))
        for r in self.status:
            with self.subTest(project=r["Project_ID"]):
                x = {k:float(r[k]) for k in keys}
                self.assertEqual(r["Status_Date"], self.program["Status_Date"])
                for k,v in (("CV_USD",x["EV_USD"]-x["AC_USD"]),("SV_USD",x["EV_USD"]-x["PV_USD"]),("VAC_USD",x["BAC_USD"]-x["EAC_USD"]),("ETC_USD",x["EAC_USD"]-x["AC_USD"])):
                    self.near(x[k],v)
                for k,den in (("CPI","AC_USD"),("SPI","PV_USD")):
                    if x[den] == 0:
                        self.assertEqual(r[k],"")
                    else:
                        self.near(float(r[k]),x["EV_USD"]/x[den],.000051)
        for k in keys:
            self.near(sum(float(r[k]) for r in self.projects),float(self.program[k]))

    def test_monthly_reconciliation(self):
        months = [r["Reporting_Month"] for r in self.monthly]
        self.assertEqual(months, sorted(set(months)))
        self.assertEqual(months[-1], self.program["Status_Date"][:7])
        for k in ("PV","EV","AC"):
            running=0
            for r in self.monthly:
                running += float(r["Monthly_"+k+"_USD"])
                self.near(running,float(r["Cumulative_"+k+"_USD"]))
            self.near(running,float(self.program[k+"_USD"]))
        for r in self.projects:
            rows=[x for x in self.detail if x["Project_ID"]==r["Project_ID"] and x["Reporting_Month"]==months[-1]]
            self.assertEqual(len(rows),1)
            for k,prefix in (("PV","Baseline"),("EV","Scenario"),("AC","Scenario")):
                self.near(float(rows[0][prefix+"_Cumulative_"+k+"_USD"]),float(r[k+"_USD"]))

    def test_schedule_variance(self):
        for r in self.schedule:
            self.assertEqual((date.fromisoformat(r["Approved_Recovery_Baseline_Finish"])-date.fromisoformat(r["Prior_Approved_Baseline_Finish"])).days, int(r["Finish_Variance_Calendar_Days"]))

    def test_forecast_methods(self):
        for r in self.projects:
            method=r["EAC_Method"]
            if method=="FINAL_INCURRED_COST_ASSUMED_NO_REMAINING_WORK":
                self.near(float(r["EAC_USD"]),float(r["AC_USD"]))
            elif method=="BAC_UNCHANGED_NOT_PERFORMANCE_FORECAST":
                self.near(float(r["EAC_USD"]),float(r["BAC_USD"]))
            elif method=="BAC_DIVIDED_BY_CPI_INDICATIVE":
                self.near(float(r["EAC_USD"]),float(r["BAC_USD"])*float(r["AC_USD"])/float(r["EV_USD"]),1.0)
            else:
                self.fail("Unknown forecast method: "+method)
        self.assertEqual(self.program["EAC_Method"],"SUM_OF_PROJECT_EACS_NOT_PROGRAM_BAC_DIV_CPI")

    def test_references_and_commitments(self):
        ids={r["Project_ID"] for r in self.projects}
        for rows in (self.schedule,self.scenario,self.wbs):
            self.assertEqual({r["Project_ID"] for r in rows},ids)
        for rows in (self.detail,self.commitments):
            self.assertTrue({r["Project_ID"] for r in rows} <= ids)
        self.assertEqual(len({r["Commitment_ID"] for r in self.commitments}),len(self.commitments))
        for r in self.commitments:
            self.near(float(r["Unincurred_Commitment_USD"]),max(0,float(r["Authorized_Commitment_USD"])-float(r["Cumulative_AC_At_Cutoff_USD"])))

if __name__ == "__main__":
    unittest.main(verbosity=2)
