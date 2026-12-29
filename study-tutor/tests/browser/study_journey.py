"""Optional UI smoke test: start a local production server, then run this file.
TEST_BASE_URL and optional CHROMIUM_PATH select a loopback app and a local binary.
Requires Python Playwright. No remote website, account, or credentials are used.
"""
import os
import re
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright, expect

base = os.getenv('TEST_BASE_URL', 'http://127.0.0.1:8000').rstrip('/')
assert urlparse(base).hostname in ('localhost', '127.0.0.1')
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'), headless=True,
                                args=['--no-sandbox', '--disable-dev-shm-usage'])
    for width, height in [(390, 844), (1365, 900)]:
        context = browser.new_context(viewport={'width': width, 'height': height})
        page = context.new_page()
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.route('**/*', lambda route: route.continue_() if route.request.url.startswith(base+'/') else route.abort())
        page.goto(base+'/dashboard')
        expect(page.get_by_text('No graded answers yet', exact=True)).to_be_visible()
        page.get_by_role('textbox', name='Focus topic').fill('ratios')
        page.get_by_role('button', name='Add topic').click()
        page.get_by_role('link', name='Open practice lab').click()
        page.get_by_role('button', name='Start five questions').click()
        # Answer, check feedback, resume a partially completed set, finish.
        page.get_by_role('radio').first.check()
        page.get_by_role('button', name='Check answer').click()
        expect(page.get_by_role('button', name='Next question')).to_be_visible()
        page.reload()
        expect(page.get_by_text('Question 2 of 5', exact=False)).to_be_visible()
        for i in range(2,6):
            page.get_by_role('radio').first.check()
            page.get_by_role('button', name='Check answer').click()
            page.get_by_role('button', name='Next question' if i<5 else 'See results').click()
        expect(page.get_by_text('Set complete', exact=True)).to_be_visible()
        page.get_by_role('link', name='View study dashboard').click()
        expect(page.get_by_text('1 completed practice set retained')).to_be_visible()
        page.goto(base+'/chapters?chapter=Quantitative_Aptitude%2F02_Percentage')
        dialog=page.get_by_role('dialog')
        dialog.get_by_role('button',name='Mark as read').click()
        expect(dialog.get_by_role('button',name='Marked as read')).to_be_visible()
        dialog.get_by_role('link',name='My progress').click()
        expect(page.get_by_text('1 chapter marked read')).to_be_visible()
        page.get_by_role('link',name='Open planner').click()
        expect(page.get_by_role('textbox',name='Focus topics')).to_have_value('ratios')
        # Build a real skill-specific error pattern and accept it in the planner.
        page.goto(base+'/practice')
        page.get_by_label('Focus',exact=True).select_option('ratio')
        page.get_by_role('button',name='Start five questions').click()
        for i in range(5):
            prompt=page.locator('fieldset legend').inner_text()
            x,y,total=map(int,re.search(r'ratio (\d+):(\d+)\. With (\d+) total',prompt).groups())
            correct=x*total//(x+y)
            options=page.get_by_role('radio')
            for option in options.all():
                if int(option.locator('..').inner_text().strip())!=correct:
                    option.check()
                    break
            page.get_by_role('button',name='Check answer').click()
            page.get_by_role('button',name='Next question' if i<4 else 'See results').click()
        page.goto(base+'/study-plan')
        expect(page.get_by_text('Ratios: 5 missed of 5')).to_be_visible()
        page.get_by_role('textbox',name='Focus topics').fill('English')
        include=page.get_by_role('button',name='Include Ratios in plan')
        include.click()
        expect(include).to_be_disabled()
        expect(page.get_by_role('textbox',name='Focus topics')).to_have_value('English, Ratios')
        page.get_by_role('combobox').nth(1).select_option('RRB NTPC')
        page.get_by_role('button',name='Create Roadmap').click()
        expect(page.get_by_text('Local template (no AI)',exact=True)).to_be_visible()
        expect(page.get_by_text('English, Ratios.',exact=False).first).to_be_visible()
        page.goto(base+'/chat')
        page.get_by_role('textbox',name='Question for the tutor').fill('trignometry')
        page.get_by_role('button',name='Ask Tutor').click()
        expect(page.get_by_text('AI tutoring is unavailable right now.',exact=False).first).to_be_visible()
        expect(page.locator('a[href*="Trigonometry"]').first).to_be_visible()
        page.reload()
        expect(page.get_by_text('trignometry',exact=True)).to_be_visible()
        page.get_by_role('button', name='Clear View').click()
        expect(page.get_by_text('Ready to Assist')).to_be_visible()
        assert not errors, errors
        context.close()
        print(f'{width}x{height}: fresh dashboard → focus → set → reload → result → chapter → planner → tutor passed')
    browser.close()
