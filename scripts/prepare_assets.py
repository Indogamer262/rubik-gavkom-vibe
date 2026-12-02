#!/usr/bin/env python3
"""
Extracts and optimizes the local zip assets in ./assets/ into ./public/models/
without requiring any external dependencies.
"""

import json
import math
import os
import struct
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ASSETS_DIR = os.path.join(ROOT, "assets")
OUT_DIR = os.path.join(ROOT, "public", "models")

# Materials in the SketchUp pool house export that consist mainly of ultra-dense
# decorative foliage/furniture (millions of triangles) rather than core architecture.
SKIP_MATERIAL_PREFIXES = (
    "HartconePalm",
    "cherry-",
    "bambu",
    "Cadeira_Leg",
    "billiani_doll",
    "Metal_Aluminum_Anodized",
    "Archontophoenix",
    "iTrees_",
    "edge_color",
)

# High-poly merged/porcelain materials where we keep structural triangles (edge > 2.5 in)
# and discard millimeter-scale faucet/fixture tessellation.
FILTER_SMALL_TRIS_MATS = {
    "K_Basin_Porcelain",
    "Merged_materials",
    "material_14",
    "Standardmaterial1",
    "Color_007_1",
}

INCH_TO_METER = 0.0254
RAW_GROUND_Z = 42.71653366088867


def prepare_laptop():
    zip_path = os.path.join(ASSETS_DIR, "hp-victus-gaming-laptop.zip")
    out_laptop = os.path.join(OUT_DIR, "hp-victus")
    os.makedirs(out_laptop, exist_ok=True)
    with zipfile.ZipFile(zip_path, "r") as zf:
        zf.extractall(out_laptop)
    print(f"[laptop] Extracted to {out_laptop}")


def pack_glb(json_obj, bin_bytes, out_path):
    json_bytes = json.dumps(json_obj, separators=(",", ":")).encode("utf-8")
    while len(json_bytes) % 4 != 0:
        json_bytes += b" "
    bin_padded = bytearray(bin_bytes)
    while len(bin_padded) % 4 != 0:
        bin_padded += b"\x00"

    total_len = 12 + 8 + len(json_bytes) + 8 + len(bin_padded)
    header = struct.pack("<III", 0x46546C67, 2, total_len)
    json_chunk = struct.pack("<II", len(json_bytes), 0x4E4F534A) + json_bytes
    bin_chunk = struct.pack("<II", len(bin_padded), 0x004E4942) + bytes(bin_padded)
    with open(out_path, "wb") as f:
        f.write(header + json_chunk + bin_chunk)


def prepare_pool_house():
    zip_path = os.path.join(ASSETS_DIR, "2025-09-29modernmodularpoolhousetypenewvi.zip")
    out_glb = os.path.join(OUT_DIR, "pool-house.glb")
    os.makedirs(OUT_DIR, exist_ok=True)

    with zipfile.ZipFile(zip_path, "r") as zf:
        gltf = json.loads(zf.read("scene.gltf"))
        src_bin = zf.read("scene.bin")

        # First pass: determine center X/Y of valid non-outlier architecture
        valid_xs, valid_ys = [], []
        for mesh in gltf.get("meshes", []):
            for prim in mesh.get("primitives", []):
                if prim.get("mode", 4) != 4:
                    continue
                pos_acc = gltf["accessors"][prim["attributes"]["POSITION"]]
                mn, mx = pos_acc.get("min", [0, 0, 0]), pos_acc.get("max", [0, 0, 0])
                if mx[0] <= 1000 and mx[1] <= 3500:
                    valid_xs.extend([mn[0], mx[0]])
                    valid_ys.extend([mn[1], mx[1]])

        cx = (min(valid_xs) + max(valid_xs)) * 0.5
        cy = (min(valid_ys) + max(valid_ys)) * 0.5

        bin_buf = bytearray()
        buffer_views = []
        accessors = []
        primitives_out = []
        used_mat_map = {}
        used_tex_map = {}
        used_img_map = {}
        materials_out = []
        textures_out = []
        images_out = []

        def align4():
            while len(bin_buf) % 4 != 0:
                bin_buf.append(0)

        def get_image_index(src_img_idx):
            if src_img_idx in used_img_map:
                return used_img_map[src_img_idx]
            img_info = gltf["images"][src_img_idx]
            uri = img_info["uri"]
            img_bytes = zf.read(uri)
            mime = "image/png" if uri.lower().endswith(".png") else "image/jpeg"
            align4()
            offset = len(bin_buf)
            bin_buf.extend(img_bytes)
            bv_idx = len(buffer_views)
            buffer_views.append({"buffer": 0, "byteOffset": offset, "byteLength": len(img_bytes)})
            new_idx = len(images_out)
            images_out.append({"bufferView": bv_idx, "mimeType": mime})
            used_img_map[src_img_idx] = new_idx
            return new_idx

        def get_texture_index(src_tex_idx):
            if src_tex_idx in used_tex_map:
                return used_tex_map[src_tex_idx]
            src_tex = gltf["textures"][src_tex_idx]
            new_img = get_image_index(src_tex["source"])
            new_idx = len(textures_out)
            textures_out.append({"sampler": 0, "source": new_img})
            used_tex_map[src_tex_idx] = new_idx
            return new_idx

        def get_material_index(src_mat_idx):
            if src_mat_idx in used_mat_map:
                return used_mat_map[src_mat_idx]
            src_mat = gltf["materials"][src_mat_idx]
            pbr_src = src_mat.get("pbrMetallicRoughness", {})
            pbr = {
                "metallicFactor": pbr_src.get("metallicFactor", 0.0),
                "roughnessFactor": pbr_src.get("roughnessFactor", 0.75),
            }
            if "baseColorFactor" in pbr_src:
                pbr["baseColorFactor"] = pbr_src["baseColorFactor"]
            if "baseColorTexture" in pbr_src:
                pbr["baseColorTexture"] = {
                    "index": get_texture_index(pbr_src["baseColorTexture"]["index"])
                }
            mat_out = {
                "name": src_mat.get("name", f"mat_{src_mat_idx}"),
                "pbrMetallicRoughness": pbr,
                "doubleSided": True,
            }
            if "alphaMode" in src_mat:
                mat_out["alphaMode"] = src_mat["alphaMode"]
            new_idx = len(materials_out)
            materials_out.append(mat_out)
            used_mat_map[src_mat_idx] = new_idx
            return new_idx

        total_tris_kept = 0
        total_verts_kept = 0

        for mesh in gltf.get("meshes", []):
            for prim in mesh.get("primitives", []):
                if prim.get("mode", 4) != 4 or "indices" not in prim:
                    continue
                mat_idx = prim.get("material")
                mat_name = gltf["materials"][mat_idx].get("name", "") if mat_idx is not None else ""
                if any(mat_name.startswith(pref) for pref in SKIP_MATERIAL_PREFIXES):
                    continue

                attrs = prim["attributes"]
                pos_acc = gltf["accessors"][attrs["POSITION"]]
                pos_bv = gltf["bufferViews"][pos_acc["bufferView"]]
                pos_off = pos_bv.get("byteOffset", 0) + pos_acc.get("byteOffset", 0)
                pos_stride = pos_bv.get("byteStride", 12)

                norm_acc = gltf["accessors"][attrs["NORMAL"]] if "NORMAL" in attrs else None
                if norm_acc:
                    norm_bv = gltf["bufferViews"][norm_acc["bufferView"]]
                    norm_off = norm_bv.get("byteOffset", 0) + norm_acc.get("byteOffset", 0)
                    norm_stride = norm_bv.get("byteStride", 12)

                uv_acc = gltf["accessors"][attrs["TEXCOORD_0"]] if "TEXCOORD_0" in attrs else None
                if uv_acc:
                    uv_bv = gltf["bufferViews"][uv_acc["bufferView"]]
                    uv_off = uv_bv.get("byteOffset", 0) + uv_acc.get("byteOffset", 0)
                    uv_stride = uv_bv.get("byteStride", 8)

                idx_acc = gltf["accessors"][prim["indices"]]
                idx_bv = gltf["bufferViews"][idx_acc["bufferView"]]
                idx_off = idx_bv.get("byteOffset", 0) + idx_acc.get("byteOffset", 0)
                is_u32 = idx_acc["componentType"] == 5125
                idx_fmt = "<III" if is_u32 else "<HHH"
                idx_stride = 12 if is_u32 else 6

                tri_count = idx_acc["count"] // 3
                filter_small = mat_name in FILTER_SMALL_TRIS_MATS
                min_edge = 2.5 if filter_small else 0.0

                kept_tris = []
                for t in range(tri_count):
                    i0, i1, i2 = struct.unpack_from(idx_fmt, src_bin, idx_off + t * idx_stride)
                    p0 = struct.unpack_from("<fff", src_bin, pos_off + i0 * pos_stride)
                    p1 = struct.unpack_from("<fff", src_bin, pos_off + i1 * pos_stride)
                    p2 = struct.unpack_from("<fff", src_bin, pos_off + i2 * pos_stride)

                    # Drop outlier island at (3200, 6400) and anything below y/x stray
                    if (
                        p0[0] > 1000 or p1[0] > 1000 or p2[0] > 1000
                        or p0[1] > 3500 or p1[1] > 3500 or p2[1] > 3500
                    ):
                        continue

                    if min_edge > 0.0:
                        d01 = (p0[0]-p1[0])**2 + (p0[1]-p1[1])**2 + (p0[2]-p1[2])**2
                        d12 = (p1[0]-p2[0])**2 + (p1[1]-p2[1])**2 + (p1[2]-p2[2])**2
                        d20 = (p2[0]-p0[0])**2 + (p2[1]-p0[1])**2 + (p2[2]-p0[2])**2
                        if max(d01, d12, d20) < min_edge * min_edge:
                            continue

                    kept_tris.append((i0, i1, i2))

                if not kept_tris:
                    continue

                # Remap vertices compactly
                remap = {}
                new_indices = []
                pos_list = []
                norm_list = []
                uv_list = []
                pmin = [1e9, 1e9, 1e9]
                pmax = [-1e9, -1e9, -1e9]

                for tri in kept_tris:
                    for old_i in tri:
                        new_i = remap.get(old_i)
                        if new_i is None:
                            new_i = len(pos_list)
                            remap[old_i] = new_i
                            rx, ry, rz = struct.unpack_from("<fff", src_bin, pos_off + old_i * pos_stride)
                            # Convert Z-up inches -> Y-up meters centered at (cx, cy) with ground at Y=0
                            mx = (rx - cx) * INCH_TO_METER
                            my = (rz - RAW_GROUND_Z) * INCH_TO_METER
                            mz = -(ry - cy) * INCH_TO_METER
                            pos_list.append((mx, my, mz))
                            if mx < pmin[0]: pmin[0] = mx
                            if my < pmin[1]: pmin[1] = my
                            if mz < pmin[2]: pmin[2] = mz
                            if mx > pmax[0]: pmax[0] = mx
                            if my > pmax[1]: pmax[1] = my
                            if mz > pmax[2]: pmax[2] = mz

                            if norm_acc:
                                nx, ny, nz = struct.unpack_from("<fff", src_bin, norm_off + old_i * norm_stride)
                                nlen = math.sqrt(nx*nx + ny*ny + nz*nz) or 1.0
                                norm_list.append((nx / nlen, nz / nlen, -ny / nlen))
                            if uv_acc:
                                u, v = struct.unpack_from("<ff", src_bin, uv_off + old_i * uv_stride)
                                uv_list.append((u, v))
                        new_indices.append(new_i)

                vcount = len(pos_list)
                total_verts_kept += vcount
                total_tris_kept += len(kept_tris)

                # Write POSITION
                align4()
                pos_offset = len(bin_buf)
                for p in pos_list:
                    bin_buf.extend(struct.pack("<fff", *p))
                pos_bv_idx = len(buffer_views)
                buffer_views.append({"buffer": 0, "byteOffset": pos_offset, "byteLength": vcount * 12, "target": 34962})
                pos_acc_idx = len(accessors)
                accessors.append({
                    "bufferView": pos_bv_idx,
                    "componentType": 5126,
                    "count": vcount,
                    "type": "VEC3",
                    "min": pmin,
                    "max": pmax,
                })
                prim_attrs = {"POSITION": pos_acc_idx}

                if norm_acc:
                    align4()
                    norm_offset = len(bin_buf)
                    for n in norm_list:
                        bin_buf.extend(struct.pack("<fff", *n))
                    norm_bv_idx = len(buffer_views)
                    buffer_views.append({"buffer": 0, "byteOffset": norm_offset, "byteLength": vcount * 12, "target": 34962})
                    norm_acc_idx = len(accessors)
                    accessors.append({"bufferView": norm_bv_idx, "componentType": 5126, "count": vcount, "type": "VEC3"})
                    prim_attrs["NORMAL"] = norm_acc_idx

                if uv_acc:
                    align4()
                    uv_offset = len(bin_buf)
                    for uv in uv_list:
                        bin_buf.extend(struct.pack("<ff", *uv))
                    uv_bv_idx = len(buffer_views)
                    buffer_views.append({"buffer": 0, "byteOffset": uv_offset, "byteLength": vcount * 8, "target": 34962})
                    uv_acc_idx = len(accessors)
                    accessors.append({"bufferView": uv_bv_idx, "componentType": 5126, "count": vcount, "type": "VEC2"})
                    prim_attrs["TEXCOORD_0"] = uv_acc_idx

                # Write INDICES (u16 when possible)
                align4()
                idx_offset = len(bin_buf)
                use_u16 = vcount <= 65535
                pack_ch = "<H" if use_u16 else "<I"
                for idx_val in new_indices:
                    bin_buf.extend(struct.pack(pack_ch, idx_val))
                idx_byte_len = len(new_indices) * (2 if use_u16 else 4)
                idx_bv_idx = len(buffer_views)
                buffer_views.append({"buffer": 0, "byteOffset": idx_offset, "byteLength": idx_byte_len, "target": 34963})
                idx_acc_idx = len(accessors)
                accessors.append({
                    "bufferView": idx_bv_idx,
                    "componentType": 5123 if use_u16 else 5125,
                    "count": len(new_indices),
                    "type": "SCALAR",
                })

                prim_out = {"attributes": prim_attrs, "indices": idx_acc_idx, "mode": 4}
                if mat_idx is not None:
                    prim_out["material"] = get_material_index(mat_idx)
                primitives_out.append(prim_out)

    # Group primitives into a single clean node/mesh (split into meshes of 1 primitive each for easy culling)
    meshes_out = [{"primitives": [p]} for p in primitives_out]
    nodes_out = [{"name": "PoolHouseComplex", "children": list(range(1, len(meshes_out) + 1))}]
    for i in range(len(meshes_out)):
        nodes_out.append({"mesh": i})

    glb_json = {
        "asset": {"version": "2.0", "generator": "prepare_assets.py"},
        "scene": 0,
        "scenes": [{"nodes": [0]}],
        "nodes": nodes_out,
        "meshes": meshes_out,
        "materials": materials_out,
        "textures": textures_out,
        "images": images_out,
        "samplers": [{"magFilter": 9729, "minFilter": 9987, "wrapS": 10497, "wrapT": 10497}],
        "bufferViews": buffer_views,
        "accessors": accessors,
        "buffers": [{"byteLength": len(bin_buf)}],
    }

    pack_glb(glb_json, bin_buf, out_glb)
    size_mb = os.path.getsize(out_glb) / (1024 * 1024)
    print(
        f"[pool-house] Packed {out_glb}: {size_mb:.2f} MB, "
        f"{len(meshes_out)} meshes, {total_verts_kept:,} verts, {total_tris_kept:,} tris, "
        f"{len(materials_out)} mats, {len(images_out)} textures"
    )


if __name__ == "__main__":
    prepare_laptop()
    prepare_pool_house()
