# automation/

Workflows run inside the platform's own engine (see [docs/automation](../docs/automation/README.md)), so this folder holds no runtime code.

Use it for exported external workflows, such as n8n JSON exports that receive the platform's signed "Call n8n" step. Each n8n workflow should check the `X-ABA-Signature` header against the shared secret before acting.
