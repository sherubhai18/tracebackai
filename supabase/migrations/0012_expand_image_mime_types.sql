-- 0012_expand_image_mime_types.sql
-- Expand allowed image MIME types on private item-photos bucket (keeping SVG disallowed)

update storage.buckets
set allowed_mime_types = array[
  'image/jpeg',
  'image/jpg',
  'image/pjpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/avif',
  'image/bmp',
  'image/heic',
  'image/heif'
]
where id = 'item-photos';
