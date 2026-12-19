"""Health check of the preview backend container (stdlib only, Python 3.7).

Healthy means: an anonymous request to a protected endpoint is answered 401. A 200 would mean authentication is
broken, and any other answer or no answer means the server is not up yet.
"""
import sys
import urllib.error
import urllib.request

URL = "http://127.0.0.1:8000/users/account/me/fetch/"

try:
    urllib.request.urlopen(URL, timeout=3)
except urllib.error.HTTPError as error:
    sys.exit(0 if error.code == 401 else 1)
except Exception:
    sys.exit(1)
sys.exit(1)
