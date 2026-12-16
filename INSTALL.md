# Install guide

You set this up once, in about 10 minutes. Use a laptop or desktop computer, and pick the one browser you normally use for Blackboard.

Shortcuts below are for Windows. **On a Mac, use the Command key wherever you see Ctrl.**

## Part 1: Install Tampermonkey

Tampermonkey is a browser add-on that runs small helper programs called scripts. Follow the steps for **your browser only**.

### Chrome

1. Go to the [Tampermonkey page in the Chrome Web Store](https://chromewebstore.google.com/detail/tampermonkey/dhdgffkkebhmkfjojejmpbldmpobfkfo).
2. Click **Add to Chrome**, then **Add extension**.
3. Click the **puzzle piece** icon near the top right, then the **pushpin** next to Tampermonkey.
4. **Right-click** the Tampermonkey icon and choose **Manage extension**.
5. Turn on **Allow User Scripts**. The script will not work without this step.
6. Close Chrome completely, then open it again.

### Microsoft Edge

1. Go to the [Tampermonkey page in the Edge Add-ons store](https://microsoftedge.microsoft.com/addons/detail/tampermonkey/iikmkjmpaadaobahmlepeloendndfphd).
2. Click **Get**, then **Add extension**.
3. Click the **puzzle piece** icon, then the **eye** or **pushpin** next to Tampermonkey.
4. **Right-click** the Tampermonkey icon and choose **Manage extension**.
5. Turn on **Allow User Scripts**. If you don't see it, go to `edge://extensions` and turn on **Developer mode** instead.
6. Close Edge completely, then open it again.

### Firefox

1. Go to the [Tampermonkey page in Firefox Add-ons](https://addons.mozilla.org/en-US/firefox/addon/tampermonkey/).
2. Click **Add to Firefox**, then **Add**.
3. Click the **puzzle piece** icon, then the **gear** next to Tampermonkey, and choose **Pin to Toolbar**.

### Safari (Mac only, paid app)

1. Buy and install [Tampermonkey from the App Store](https://apps.apple.com/app/tampermonkey/id6738342400).
2. In Safari, open **Safari > Settings > Extensions** and check the box next to **Tampermonkey**.
3. Click **Always Allow on Every Website** and confirm.

## Part 2: Install the script

1. Open [bb-ultra-text-collector.user.js](bb-ultra-text-collector.user.js) on GitHub.
2. Click the **Copy raw file** button (two overlapping squares) above the code.
3. Click the **Tampermonkey** icon in your browser, then **Create a new script**.
4. Click in the sample code, press **Ctrl+A**, then **Delete**.
5. Press **Ctrl+V** to paste, then **Ctrl+S** to save.
6. Check that **BB Ultra Discussion Text Collector** is in the list and switched on.

To update later, delete the old script in Tampermonkey and repeat these steps.

## Part 3: Copy a discussion

1. Open the discussion in Blackboard. If it was already open, refresh the page.
2. Click the green **Collect text** button in the bottom left corner, and wait.
3. Compare the post and reply totals at the top of the panel with Blackboard's.
4. Choose **Without names** or **With names**.
5. Click the **Copy all** button, then paste into Word with **Ctrl+V**.
6. Read the text before you share it. Some identifying details can remain.

## If something doesn't work

| What you see | What to try |
|---|---|
| No green button | Refresh the page. Check that Tampermonkey and the script are both on. In Chrome or Edge, check **Allow User Scripts**. |
| No button, and your school's Blackboard address is different | See [Using it at another school](README.md#using-it-at-another-school). |
| Totals don't match | Refresh the page and click **Collect text** again. |
| "With names" is grayed out | Blackboard did not share the class list. Refresh and try again. |
| The store or a setting is blocked | Your computer may be managed by your school. Ask your IT help desk. |
| Anything else | Click **Diagnose**, then **Copy report**, and include it in a GitHub issue. |
