# EntryGo transactional email setup

EntryGo sends application emails through the Zoho CPaaS email API from the Supabase Edge Function `entrygo-email`.

## Important: Auth SMTP and application email are separate

Supabase **Authentication → SMTP Settings** controls Supabase Auth messages (such as email confirmation and password recovery). EntryGo registration messages are sent by the `entrygo-email` Edge Function, so Auth SMTP credentials are not automatically available to that function.

Zoho CPaaS provides separate credentials for SMTP and API. EntryGo uses the **API** method for server-side transactional notifications.

## Add Edge Function secrets

In Supabase Dashboard, open the EntryGo project, then go to **Edge Functions → Secrets** and add:

| Secret | Value |
| --- | --- |
| `ZOHO_CPAAS_API_KEY` | The Send Mail Token / API key from Zoho CPaaS → Agent → SMTP/API → API. Paste the raw token; the function also strips an accidental `Zoho-enczapikey ` prefix. |
| `ENTRYGO_EMAIL_FROM` | A verified sender email address enabled for that Zoho CPaaS Agent |
| `ENTRYGO_EMAIL_NAME` | Sender display name, for example `EntryGo By ShahDhairyaH` |
| `ENTRYGO_EMAIL_ORIGIN` | `https://entrygo.live` |

The Supabase Edge Function runtime provides `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` automatically. Do not add those values to browser configuration or commit them to GitHub.

The Indian CPaaS data-center API endpoint used by this deployment is:

```text
https://cpaas.zoho.in/v1.1/email
```

Use the endpoint shown in your own Zoho CPaaS API sample if your account is hosted in another data center. The API token is not the SMTP password. A 401 response from Zoho means the API Send Mail Token is not valid for the selected Agent/data centre; regenerate or copy the token from that Agent's SMTP/API → API tab, then replace the `ZOHO_CPAAS_API_KEY` Edge Function secret. Do not paste the SMTP password.

## If configuring Supabase Auth SMTP separately

For Zoho CPaaS SMTP, the documented values are:

| Setting | Value |
| --- | --- |
| SMTP host | `smtp.zeptomail.com` |
| Port | `465` (SSL) or `587` (TLS) |
| Username | `emailapikey` (or the From address, where supported) |
| Password | The SMTP password from the Zoho CPaaS SMTP tab |

Do not use the API Send Mail Token as the SMTP password, or the SMTP password as `ZOHO_CPAAS_API_KEY`.

## Transactional email design

HTML notifications use a responsive, branded EntryGo layout with event information and an event schedule showing both start and end times in India Standard Time (IST). The shared footer includes:

- Digital Pass System powered by [entrygo.live](https://entrygo.live/)
- Event Technology managed by [shahdhairyah.in](https://shahdhairyah.in/)

The schedule is read from the event's `starts_at` and `ends_at` fields. If either time has not been configured on the event, the email displays "To be announced" rather than inventing a time.

## Notification workflow

- Quick Pass Generator: after a live organiser creates one pass with an attendee email, EntryGo sends the digital pass link automatically. The mailer verifies the organiser session and event `passes` permission, then reads the recipient and pass token from Supabase; failed sends can be retried without creating another pass.
- Registration submitted: send a confirmation with a private registration status link.
- Automatic approval + free: send a second email with the digital pass link.
- Automatic approval + paid: send the approval/payment email and status link. The status page provides the secure Cashfree checkout.
- Manual approval: send the pending-review email and status link.
- Manual approval + free: send the pass link after the admin approves.
- Manual approval + paid: send the payment instructions and status link after admin approval.
- Verified payment: send the digital pass link only after Cashfree verification succeeds.
- Rejection: send a rejection notice and status link.

The email-specific status token is randomly generated. Only its SHA-256 hash is stored in Supabase. Notification records prevent duplicate sends for the same registration transition. A failed send can be retried by the same trigger after configuration is corrected.

## Deployment verification

The Supabase project should show these Edge Functions as active:

- `entrygo-email`
- `entrygo-payment`

After saving the Zoho API key and sender secrets, test with a new registration using an email address you control. Verify both the delivered message and its status link before enabling the workflow for a public event.
