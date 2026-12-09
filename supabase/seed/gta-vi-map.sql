-- Points the GTA VI map at the Leonida map that ships with the site
-- (public/maps/gta-vi-leonida: 5868 x 8192 px, 6 zoom levels of 256 px tiles), cut from Rockstar's
-- official printable Leonida map (5775 x 7900, rockstargames.com/VI/media), cropped to the poster's map frame.
-- Same image and framing as the uploaded map, so every pin stays where it was.
update public.game_maps
set src = '/maps/gta-vi-leonida/preview.jpg',
    tiles = '/maps/gta-vi-leonida',
    width = 5868,
    height_px = 8192,
    max_zoom = 5,
    height = round(1000 * 8192 / 5868.0),
    updated_at = now()
where game_id = 'grand-theft-auto-vi';
