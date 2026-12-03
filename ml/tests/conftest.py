import sys
from pathlib import Path

# Supaya `import lelaku_ml` jalan saat pytest dijalankan dari folder ml/.
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import lelaku_ml.paths  # noqa: E402, F401  (menambahkan backend/ ke sys.path)
