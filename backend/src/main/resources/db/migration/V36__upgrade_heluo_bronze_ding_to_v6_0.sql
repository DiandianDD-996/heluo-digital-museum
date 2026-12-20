-- Publish the v6.0 full-resolution (250k triangles, Meshopt-compressed) aged-bronze PBR derivative
-- and its matching high-fidelity mobile build while keeping v5.5 archives intact for rollback.
UPDATE exhibits_3d
SET model_url = '/media/models/heluo-bronze-ding-v6.0.glb',
    model_source_ref = 'MODEL-HELUO-BRONZE-DING-V6-0-CMA-1962-281-CC0-FULLRES-METALLIC-PBR',
    model_format = 'GLB',
    model_size_bytes = 4128416,
    mobile_model_url = '/media/models/heluo-bronze-ding-v6.0-mobile.glb',
    mobile_model_size_bytes = 1407184
WHERE slug = 'heluo-bronze-ding-3d';
