# OpenRouter (optional AI) — configuration guide

**The application is fully functional without any of this.** No route calls the AI module today; it exists so features can be added later without touching the core workflow.

## Enable
Set these **backend** environment variables (never in the frontend):
```
AI_ENABLED=true
OPENROUTER_API_KEY=<your key>
OPENROUTER_MODEL=<any model id from openrouter.ai/models>   # deliberately no default
# optional: OPENROUTER_BASE_URL (default https://openrouter.ai/api/v1), AI_TIMEOUT_SECONDS (default 20)
```
All three of `AI_ENABLED`, key and model are required; otherwise `AIService.enabled` is `False` and `complete()` raises `AIDisabledError`.

## Use (backend code only)
```python
from app.ai import get_ai_service, AIDisabledError, AIProviderError
ai = get_ai_service()
if ai.enabled:
    try: text = ai.complete([{"role": "user", "content": "..."}], max_tokens=200)
    except AIProviderError: text = None        # always degrade gracefully
```
## Guard-rails built in
* Key read from env only, wrapped in `SecretStr` (not in `repr`/logs); errors are logged by class name only; `AIProviderError` never contains provider text.
* Hard timeout; every network/HTTP/parse failure becomes `AIProviderError`.
* Nothing is sent automatically; **do not** auto-approve/reject, and obtain explicit consent before sending suggestion text or project data to a third party (it is employee-authored, potentially confidential content).
* Tested with a mocked transport (`tests/test_platform.py`): disabled-by-default, config combinations, request shape, 4 failure modes, key not leaked. **Not tested against the real OpenRouter service.**
