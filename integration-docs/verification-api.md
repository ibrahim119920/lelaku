# Verification API

> **Sementara / demo:** unggah dokumen **langsung** menandai driver sebagai
> `verified`. Tidak ada review admin. Jangan dipakai untuk pengguna umum sebelum
> alur approve/reject dibuat.

Semua endpoint butuh sesi login (cookie `lelaku_session`).

## GET /verification/driver/me

Mengembalikan status verifikasi driver saat ini.

```json
{
  "status": "unverified",
  "document_url": null
}
```

Nilai `status`: `unverified`, `pending`, `verified`, `rejected`.

## POST /verification/driver

Mengunggah dokumen identitas. Body `multipart/form-data` dengan field
`document`.

- Format: JPG, PNG, atau PDF (dicek dari magic bytes).
- Ukuran maksimal 5 MB.
- Sukses `201` dan status menjadi `verified`.
- `400` jika format/ukuran tidak valid, `401` jika belum login.

```json
{
  "status": "verified",
  "document_url": "driver/<user_id>/<uuid>.jpg"
}
```

File disimpan di `UPLOAD_DIR` (default `uploads/`) dan **tidak** dapat diakses
langsung lewat URL publik.

## GET /verification/identity/me

Mengembalikan status verifikasi identitas akun (`verified` / `unverified`).
Penumpang memakai endpoint ini; driver memakai `/verification/driver/me`.

## POST /verification/identity

Verifikasi identitas penumpang sementara: unggah = langsung `verified`,
tanpa review admin. Body `multipart/form-data` dengan field `document`
**opsional** (boleh tanpa berkas).

- Format bila ada: JPG, PNG, atau PDF (dicek dari magic bytes).
- Ukuran maksimal 5 MB.
- Sukses `201` dan `identity_status` menjadi `verified`.
- `400` jika format/ukuran tidak valid, `401` jika belum login.
