// Where each picture lies in tex/leaves.webp (2048 x 2048): x, y, width, height in pixels from the top left. Painted by tools/art/make_leaves.py
export const LEAF_SIZE = 2048;
export const LEAF = {
  frond: [0, 0, 1536, 384], poinci: [1536, 0, 512, 384], royal: [0, 384, 1536, 256], tuft: [1536, 384, 512, 128], tuft2: [1536, 512, 512, 128],
  fan: [0, 640, 512, 512], broad: [512, 640, 512, 512], whorl: [1024, 640, 512, 512], oats: [1536, 640, 256, 512], fern: [1792, 640, 256, 512],
  grape: [0, 1152, 384, 384], flower1: [384, 1152, 384, 384], flower2: [768, 1152, 384, 384], flower3: [1152, 1152, 384, 384], deadfan: [1536, 1152, 256, 256], spiky: [1792, 1152, 256, 256], mat: [1536, 1408, 512, 128],
  bark1: [0, 1536, 128, 512], bark2: [128, 1536, 128, 512], bark3: [256, 1536, 128, 512], bark4: [384, 1536, 128, 512], dead: [1280, 1536, 768, 192], areca: [1280, 1728, 768, 192],
  shaft: [1280, 1920, 128, 128], nut: [1408, 1920, 128, 128], white: [1536, 1920, 128, 128], clay: [1664, 1920, 128, 128], soil: [1792, 1920, 128, 128], dark: [1920, 1920, 128, 128],
};
// far views (pictures of whole plants), made by tools/art/make_impostors.py: side view, view from above
export const FAR_X = 512, FAR_Y = 1536;
