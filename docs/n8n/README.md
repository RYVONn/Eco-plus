# n8n workflow: sign-in and password reset codes

The backend never talks to an SMS or email provider directly. It POSTs one JSON message to an n8n webhook, and n8n sends it.

```
POST {SMS_WEBHOOK_URL}
Authorization: Bearer {SMS_WEBHOOK_TOKEN}
{ "channel": "email", "to": "name@example.com", "text": "EcoPlus password reset code: 123456 ...", "subject": "..." }
```

`subject` is sent for email only. Any 2xx answer means "sent". Anything else makes the backend answer 502 `mail_failed`, the code is marked failed and the user can ask again.

## Set up (about 10 minutes)
1. In n8n: Workflows, Import from file, choose `ecoplus-codes-workflow.json`.
2. Webhook node: create a **Header Auth** credential with name `Authorization` and value `Bearer <a long random token>`. Use the same token as `SMS_WEBHOOK_TOKEN`.
3. Send email node: pick an SMTP credential and set the From address. The "Build email" node turns the code into the branded EcoPlus HTML email (logo, colours, big code box); edit its HTML there.
4. Send SMS node: set the n8n variables `SMS_PROVIDER_URL` and `SMS_PROVIDER_TOKEN` for your Egyptian SMS provider, and change the JSON body to the field names the provider wants (`to`, `message` are placeholders).
5. Activate the workflow and copy the **production** webhook URL (it ends in `/webhook/ecoplus-otp`).
6. In Vercel, project `ecoplus-api`, set `SMS_WEBHOOK_URL` and `SMS_WEBHOOK_TOKEN`, then redeploy.

## Notes
- The workflow is set to save no execution data, so codes are not kept in n8n.
- Codes live 5 minutes, work once, allow 5 wrong tries, and are limited per account and per day by the backend.
- Only password reset codes are sent, by email. The webhook still accepts `channel: "sms"` if a provider is added later, but the backend no longer sends it.
- Do not set `OTP_DEV_CODE` in production (the backend refuses it).
