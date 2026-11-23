"""Live status privacy regression. Requires two temporary test-user session files.

Run: STATUS_OWNER_SESSION=<file> STATUS_VIEWER_SESSION=<file> python3 src/test/status.integration.py
Only changes the two supplied test accounts; never use real user sessions.
"""
import asyncio
import json
import os
from pathlib import Path

from PIL import Image
from playwright.async_api import async_playwright

APP = "http://localhost:8080"
OUT = Path("/tmp/browser/status")


async def client_call(page, expression, args=None):
    result = await page.evaluate(
        """async ([expression, args]) => {
            const { supabase } = await import('/src/integrations/supabase/client.ts');
            return await (new Function('supabase', 'args', 'return ' + expression))(supabase, args);
        }""",
        [expression, args],
    )
    assert not result.get("error"), result.get("error", {}).get("message")
    return result.get("data")


async def make_context(browser, path):
    session = json.loads(Path(path).read_text())
    context = await browser.new_context(viewport={"width": 390, "height": 844})
    page = await context.new_page()
    await page.goto(APP)
    await page.evaluate("([k,v]) => localStorage.setItem(k,v)", [session["storage_key"], json.dumps(session["session"])])
    await page.goto(APP + "/setup")
    await page.get_by_role("button", name="Continue", exact=True).click()
    for digit in "4826":
        await page.get_by_role("button", name=digit, exact=True).click()
    await page.get_by_role("button", name="Next", exact=True).click()
    for digit in "4826":
        await page.get_by_role("button", name=digit, exact=True).click()
    await page.get_by_role("button", name="Save", exact=True).click()
    await page.get_by_role("button", name="Open my chats", exact=True).click()
    await page.get_by_role("link", name="Updates", exact=True).click()
    await page.get_by_role("heading", name="Updates", exact=True).wait_for()
    return context, page, session["user_id"]


async def main():
    OUT.mkdir(parents=True, exist_ok=True)
    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=True)
        owner_context, owner, owner_id = await make_context(browser, os.environ["STATUS_OWNER_SESSION"])
        viewer_context, viewer, viewer_id = await make_context(browser, os.environ["STATUS_VIEWER_SESSION"])

        # Post real text through the UI, then read back through the database.
        await owner.get_by_role("button", name="Add status", exact=True).click()
        await owner.get_by_placeholder("Write your status…").fill("Status privacy check")
        await owner.get_by_role("button", name="Share status", exact=True).click()
        await owner.get_by_text("Status posted", exact=True).wait_for()
        rows = await client_call(owner, "supabase.from('status_updates').select('*').eq('user_id', args)", owner_id)
        assert len(rows) == 1 and rows[0]["caption"] == "Status privacy check"
        status_id = rows[0]["id"]

        # One concrete test for each visibility rule.
        invisible = await client_call(viewer, "supabase.from('status_updates').select('*').eq('user_id', args)", owner_id)
        assert invisible == [], "Strangers must not see a status"
        print("PASS: strangers cannot see statuses")

        await client_call(viewer, "supabase.rpc('send_contact_request', {p_receiver: args})", owner_id)
        pending = await client_call(viewer, "supabase.from('status_updates').select('*').eq('user_id', args)", owner_id)
        assert pending == [], "A pending request must not grant status access"
        print("PASS: pending contacts cannot see statuses")
        reqs = await client_call(owner, "supabase.from('contact_requests').select('id').eq('sender_id', args).eq('status','pending')", viewer_id)
        assert len(reqs) == 1
        await client_call(owner, "supabase.rpc('respond_contact_request', {p_request: args, p_accept: true})", reqs[0]["id"])
        visible = await client_call(viewer, "supabase.from('status_updates').select('*').eq('user_id', args)", owner_id)
        assert [r["id"] for r in visible] == [status_id], "Accepted contacts must see statuses"
        print("PASS: accepted contacts can see statuses")

        # Force the query to re-read by switching tabs, then view the posted status.
        await viewer.get_by_role("link", name="Chats", exact=True).click()
        await viewer.get_by_role("link", name="Updates", exact=True).click()
        await viewer.evaluate("async () => { const {supabase}=await import('/src/integrations/supabase/client.ts'); const {statusesQuery}=await import('/src/lib/status.ts'); const {data:{user}}=await supabase.auth.getUser(); return (await statusesQuery(user.id).queryFn()).length; }")
        # Polling refreshes the real contact ring without a full reload/PIN bypass.
        owner_profile = await client_call(owner, "supabase.from('profiles').select('display_name').eq('id',args).single()", owner_id)
        ring = viewer.get_by_role("button", name=owner_profile["display_name"], exact=True)
        await ring.wait_for(timeout=40000)
        await ring.click()
        await viewer.get_by_role("dialog", name="Status viewer").wait_for()
        await viewer.get_by_text("Status privacy check", exact=True).wait_for()
        await viewer.screenshot(path=str(OUT / "contact-status.png"))
        await viewer.get_by_role("button", name="Close", exact=True).click()
        views = await client_call(owner, "supabase.from('status_views').select('viewer_id').eq('status_id',args)", status_id)
        assert [v["viewer_id"] for v in views] == [viewer_id]
        print("PASS: opening a status records its viewer")

        # A blocked accepted contact loses access.
        await client_call(owner, "supabase.rpc('block_user',{p_user:args})", viewer_id)
        blocked = await client_call(viewer, "supabase.from('status_updates').select('*').eq('user_id',args)", owner_id)
        assert blocked == [], "Blocked contacts must not see statuses"
        print("PASS: blocked contacts cannot see statuses")
        await client_call(owner, "supabase.rpc('unblock_user',{p_user:args})", viewer_id)

        # Photo posting and private image read-back.
        photo = OUT / "test-photo.png"
        Image.new("RGB", (500, 500), color=(32, 160, 120)).save(photo)
        await owner.get_by_role("button", name="Add status", exact=True).click()
        await owner.locator('input[type="file"]').set_input_files(str(photo))
        await owner.get_by_placeholder("Add a caption…").fill("Photo privacy check")
        await owner.get_by_role("button", name="Share status", exact=True).click()
        await owner.get_by_text("Status posted", exact=True).wait_for()
        photo_rows = await client_call(owner, "supabase.from('status_updates').select('*').eq('user_id',args).not('media_path','is',null)", owner_id)
        assert len(photo_rows) == 1
        signed = await client_call(viewer, "supabase.storage.from('statuses').createSignedUrl(args,60)", photo_rows[0]["media_path"])
        response = await viewer.request.get(signed["signedUrl"])
        assert response.status == 200 and len(await response.body()) > 0
        print("PASS: accepted contacts can load private status photos")

        await owner.get_by_role("button", name="My status", exact=True).click()
        await owner.get_by_role("dialog", name="Status viewer").wait_for()
        await owner.get_by_role("button", name="Delete status", exact=True).click()
        await owner.get_by_text("Status deleted", exact=True).wait_for()
        after = await client_call(owner, "supabase.from('status_updates').select('id').eq('id',args)", status_id)
        assert after == []
        print("PASS: owner can delete a status through the UI")
        await client_call(owner, "supabase.from('status_updates').delete().eq('id',args)", photo_rows[0]["id"])
        await client_call(owner, "supabase.storage.from('statuses').remove([args])", photo_rows[0]["media_path"])
        await owner.screenshot(path=str(OUT / "updates-mobile.png"))
        await owner.set_viewport_size({"width":1280,"height":1800})
        await owner.screenshot(path=str(OUT / "updates-desktop.png"))
        await owner_context.close()
        await viewer_context.close()
        await browser.close()


asyncio.run(main())