const {test,expect}=require("@playwright/test");
const path=require("node:path"),fs=require("node:fs");
const base=process.env.HARBORVIEW_URL||"http://127.0.0.1:8765/water-capital.html";
const fixture=process.env.HARBORVIEW_FIXTURES||"tests/fixtures";
async function setup(page,broken=false){
 if(process.env.HARBORVIEW_URL)return;
 await page.route("https://cdn.jsdelivr.net/**",route=>{const url=route.request().url();const file=url.includes("chart.js")?"node_modules/chart.js/dist/chart.umd.js":"node_modules/papaparse/papaparse.min.js";return route.fulfill({path:file,contentType:"application/javascript"});});
 await page.route("https://raw.githubusercontent.com/**",route=>broken?route.fulfill({status:503,body:"unavailable"}):route.fulfill({path:path.join(fixture,route.request().url().split("/").pop()),contentType:"text/csv"}));
}
for(const viewport of [{width:1440,height:900},{width:390,height:844}])test("report interactions "+viewport.width,async({page})=>{
 await page.setViewportSize(viewport);const errors=[];page.on("pageerror",e=>errors.push(e.message));await setup(page);await page.goto(base);await expect(page.locator("#dataHealth")).toContainText("Source reconciliation passed");
 await page.locator(".nav-tile[data-page=performance]").click();await expect(page.locator("#performanceKpis")).toContainText("$96.00M");await expect(page.locator("#performanceKpis")).toContainText("$95.43M");
 await page.locator("#globalProject").selectOption("P10");await expect(page.locator("#performanceKpis")).toContainText("Not started");await expect(page.locator("#performanceKpis")).toContainText("—");
 await page.locator("#globalStatus").selectOption("CLOSED");await expect(page.locator("#insightGrid")).toContainText("No projects");
 await page.locator("#resetBtn").click();await expect(page.locator("#globalProject")).toHaveValue("ALL");await expect(page.locator("#globalStatus")).toHaveValue("ALL");
 await page.locator(".nav-btn[data-page=scorecard]").click();await expect(page.locator("#scoreTableBody tr")).toHaveCount(12);for(const m of ["SPI","EAC","VAC","CPI"]){await page.locator(".metric-tab[data-metric="+m+"]").click();await expect(page.locator(".metric-tab.active")).toHaveAttribute("data-metric",m);}
 await page.locator("#globalStatus").selectOption("CLOSED");await expect(page.locator("#scoreTableBody tr")).toHaveCount(3);await page.locator("#resetBtn").click();
 await page.locator(".nav-btn[data-page=risk]").click();await expect(page.locator("#riskKpis")).toContainText("Remaining envelope");await page.locator("#globalProject").selectOption("P07");await expect(page.locator("#riskCallout")).toContainText("No forecast overruns");
 await page.locator(".nav-btn[data-page=detail]").click();await page.locator("#detailProject").selectOption("P10");await expect(page.locator("#detailNarrative")).toContainText("has not entered measurable");
 for(const id of ["performanceScatter","forecastChart","evmTrendChart","scoreMainChart","scoreBarChart","riskParetoChart","riskTrendChart","riskScatterChart","detailTrendChart"])expect(await page.evaluate(id=>!!Chart.getChart(id),id)).toBeTruthy();
 await page.locator(".nav-btn[data-page=home]").click();await expect(page.locator("#page-home")).toBeVisible();expect(errors).toEqual([]);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();
});
test("unavailable source fails closed",async({page})=>{test.skip(!!process.env.HARBORVIEW_URL,"Do not inject errors into live monitor");await setup(page,true);await page.goto(base);await expect(page.locator("#errorBox")).toBeVisible();await expect(page.locator("#dataHealth")).toContainText("failed");await expect(page.locator("#performanceKpis")).toHaveCount(0);});
