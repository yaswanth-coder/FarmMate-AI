"""UI smoke tests using the disposable server from browser.py."""

from playwright.sync_api import expect


def exercise(p, root, shot):
    def do(label):
        p.get_by_role("button", name=label, exact=True).first.click()

    def visit(name):
        p.locator("aside nav").get_by_role("button", name=name, exact=True).click()
        expect(p.locator("main h1")).to_have_text(name)

    records = [
        ("My farms", "note", {}),
        ("Calendar", "task", {}),
        ("Crop cycles", "crop cycle", dict(crop="Tomato", cycle="Kharif")),
        ("Soil tests", "soil test", dict(ph="6.7", moisture="33")),
        ("Irrigation", "irrigation", dict(amount="5000", flow="20")),
        ("Harvest", "harvest", dict(quantity="400", grade="A", cycle="Kharif")),
        ("Market prices", "price alert", dict(threshold="2600")),
        ("Finance", "transaction", dict(amount="800", cycle="Kharif")),
        ("Inventory", "stock item", dict(stock="10", threshold="13")),
        ("Machinery", "machine", dict(hours="250", fuel="18")),
        ("Livestock", "animal", dict(weight="150", tag="Cow 4")),
        ("Sensors", "reading", dict(battery="88", temperature="32", moisture="18")),
    ]
    for page, label, data in records:
        visit(page)
        do("Add " + label)
        form = p.get_by_role("dialog")
        form.locator("[name=name]").fill("Entry " + label)
        form.locator("[name=notes]").fill("చెట్టు")
        for key, value in data.items():
            form.locator("[name=" + key + "]").fill(value)
        do("Save " + label)
        form.wait_for(state="hidden")
        p.locator(".entry").filter(has_text="Entry " + label).wait_for()
        print("Saved", label)
    visit("Reports")
    p.get_by_text("Harvest 400 kg", exact=False).first.wait_for()
    with p.expect_download() as download:
        do("Export CSV")
    csv = download.value.path().read_text(encoding="utf-8-sig")
    for _, label, _ in records:
        assert "Entry " + label in csv
    assert "చెట్టు" in csv
    assert "800" in csv
    shot("reports")
    print("Seasonal report and Unicode CSV OK")
    visit("Market prices")
    for field, value in zip(
        p.locator("main input[type=number]").all()[:3], ["2500", "400", "800"]
    ):
        field.fill(value)
    p.get_by_text("9,200", exact=False).first.wait_for()
    for page in ["Community", "Marketplace"]:
        visit(page)
        p.locator("form input[name=name]").fill("Tomato plot")
        if page == "Marketplace":
            for k, v in dict(
                price="30 INR/kg",
                quantity="100 kg",
                town="Tirupati",
                contact="test@example.org",
            ).items():
                p.locator("form input[name=" + k + "]").fill(v)
        p.locator("form [name=confirm]").check()
        do("Publish to members")
        do("Edit")
        p.locator("form input[name=name]").fill("Updated tomato")
        p.locator("form [name=confirm]").check()
        do("Update")
        p.get_by_text("Updated tomato", exact=True).wait_for()
        if page == "Community":
            do("Like · 0")
            p.get_by_role("button", name="Like · 1").wait_for()
        p.once("dialog", lambda d: d.accept())
        do("Withdraw")
        p.get_by_text("Updated tomato", exact=True).wait_for(state="hidden")
        print(page, "post lifecycle OK")
    assert len(p.request.get(root + "/api/records").json()) == len(records)
    print("Journal journey passed")
