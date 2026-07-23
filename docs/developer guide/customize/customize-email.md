[Developer Guide](../README.md) < Back | **Customize**

---

# Customize user invitation emails

Twinit sends generic invites unless you replace **Passport Service** notification templates.

## HTML sources in this repo

* [`setup/_email templates/inviteTemplate.html`](../../../setup/_email%20templates/inviteTemplate.html)
* [`setup/_email templates/inviteReminderTemplate.html`](../../../setup/_email%20templates/inviteReminderTemplate.html)

## Apply in Twinit console

1. Sign in to the Twinit console for your environment (sandbox or production).
2. Open your **application** → **Passport Service** → **Notification Templates**.
3. Edit **USER_GROUP_INVITE** — paste the invite HTML into the body; set subject (e.g. “You’re invited to Asset Intelligence”).
4. Edit **USER_GROUP_INVIT_REMINDER** — paste the reminder HTML; set subject (e.g. reminder wording).

Detailed screenshots: Quick Model View **customize/customize-email.md** or Twinit Academy advanced courses.

---

[Developer Guide](../README.md) < Back
