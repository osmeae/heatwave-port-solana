#!/usr/bin/env python3
"""Downloads the CC0 Poly Haven models and textures the art scripts use (into WORK, not into the game).
usage: ph_models.py WORKDIR"""
import json, os, sys, urllib.request
from concurrent.futures import ThreadPoolExecutor
WORK = sys.argv[1]
MODELS = '''BarberShopChair_01 CashRegister_01 CoffeeCart_01 wooden_display_shelves_01 steel_frame_shelves_01 steel_frame_shelves_03 wooden_bookshelf_worn
modern_wooden_cabinet Sofa_01 sofa_02 mid_century_lounge_chair modern_arm_chair_01 GreenChair_01 dining_chair_02 dining_table round_wooden_table_01 round_wooden_table_02
bar_chair_round_01 metal_stool_01 painted_wooden_chair_01 coffee_table_round_01 modern_coffee_table_01 side_table_01 metal_office_desk Television_01 television_02 boombox
Camera_01 cassette_player Ukulele_01 vintage_radio_transceiver ceiling_fan modern_ceiling_lamp_01 industrial_pipe_lamp desk_lamp_arm_01 carrot_cake strawberry_chocolate_cake
croissant hamburger_buns bananas food_apple_01 food_avocado_01 food_lime_01 food_pomegranate_01 lemon yellow_onion wine_bottles_01 long_life_food plastic_crate_01 plastic_crate_02
wicker_basket_01 wicker_basket_02 wooden_crate_01 potted_plant_01 potted_plant_02 potted_plant_04 ceramic_vase_01 ceramic_vase_03 antique_ceramic_vase_01 book_encyclopedia_set_01
hanging_picture_frame_02 fancy_picture_frame_01 ornate_mirror_01 standing_chalkboard_01 bleach_bottle all_purpose_cleaner multi_cleaner_bottle rubber_boots
vintage_suitcase painted_wooden_nightstand throw_pillows_01 vintage_microwave electric_stove tea_set_01 cardboard_box_01 wooden_ladder shrub_03 shrub_04 shrub_01 calathea_orbifolia_01 anthurium_botany_01 periwinkle_plant fishermans_hat planter_box_01 plastic_monobloc_chair_01
standing_picture_frame_01'''.split()
TEX = '''wood_floor_worn herringbone_parquet checkered_pavement_tiles interior_tiles terrazzo_tiles brick_wall_10 marble_01 plywood wood_table_001 concrete_floor_02 large_floor_tiles_02
square_tiled_wall denim_fabric rough_linen gingham_check laminate_floor_02 oak_veneer_01 leather_red_02'''.split()
UA = {'User-Agent': 'heatwave-art-tools'}
def get(url, path):
    if os.path.exists(path) and os.path.getsize(path): return
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=120) as r, open(path + '.part', 'wb') as f: f.write(r.read())
    os.rename(path + '.part', path)
def files(n):
    try: return json.load(urllib.request.urlopen(urllib.request.Request('https://api.polyhaven.com/files/' + n, headers=UA), timeout=60))
    except Exception as e: print('skip', n, e); return {}
def jobs_of(n, tex):
    f = files(n); out = []
    if tex:
        d = f.get('Diffuse', {}).get('1k', {}); k = 'jpg' if 'jpg' in d else next(iter(d), None)
        if k: out.append((d[k]['url'], f'{WORK}/tex/{n}.{k}'))
    elif 'gltf' in f:
        g = f['gltf']['1k']['gltf']; out.append((g['url'], f'{WORK}/models/{n}/{n}.gltf'))
        for rel, inc in g.get('include', {}).items(): out.append((inc['url'], f'{WORK}/models/{n}/{rel}'))
    return out
with ThreadPoolExecutor(8) as ex:
    J = [j for l in ex.map(lambda a: jobs_of(*a), [(m, 0) for m in MODELS] + [(t, 1) for t in TEX]) for j in l]
    print(len(J), 'files'); list(ex.map(lambda j: get(*j), J)); print('done')
