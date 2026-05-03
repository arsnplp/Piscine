require('dotenv').config();
const express  = require('express');
const multer   = require('multer');
const FormData = require('form-data');
const fetch    = require('node-fetch');
const path     = require('path');

const app    = express();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024 }
});

// Descriptions des modèles pour le prompt fallback
const POOL_DESCRIPTIONS = {
  'La Méditerranée':  'a rectangular overflow swimming pool with natural ivory stone cladding, water gently overflowing on one long side creating a mirror-like sheet effect, surrounded by large-format natural stone paving, elegant and Mediterranean in style',
  'Le Jardin Secret': 'a compact rectangular swimming pool with a warm teak wood deck surround, clean blue liner, integrated wide entry steps on one short side, white outdoor lounge chairs nearby, perfectly proportioned for a small intimate garden',
  'La Contemporaine': 'a sleek rectangular swimming pool with very dark anthracite grey stone coping and surrounding paving, matte finish, pure geometric minimalist lines, ultra-modern and architectural in style',
  'La Naturelle':     'a natural bio swimming pond with lush aquatic plants along the edges, natural rough-cut stone surrounds, a wooden rope boundary, completely eco-friendly organic appearance blending seamlessly into the garden',
  "L'Arrondie":      'an elegant oval-shaped swimming pool with curved organic edges, natural limestone coping stones, a wide integrated beach-entry shallow area on one end, a curved sunbathing ledge, surrounded by gravel and Mediterranean plants',
  "L'Infinity Sky":  'a stunning infinity-edge swimming pool with brilliant blue mosaic tiles, the far edge disappearing seamlessly into the landscape horizon, elegant travertine stone paving, creating a breathtaking sky-meets-water illusion',
  'La Familiale':    "a spacious family swimming pool with a shallow children's play area at one end and a deeper section at the other, integrated water jets and small fountain features, warm teak wood deck border"
};

function buildPrompt(modelName, hasReference) {
  if (hasReference) {
    return `You are given two images:
- Image 1: the TARGET garden photograph where the pool must be placed
- Image 2: the REFERENCE pool photograph showing the exact pool design to integrate

Insert the reference pool (Image 2) into the target garden (Image 1) with strict photorealism.

GOAL:
Seamlessly integrate the exact pool from the reference image into the provided garden image as if it physically exists there.

STRICT CONSTRAINTS:
- Preserve EXACT pool shape, geometry, proportions, and dimensions
- Preserve EXACT materials, textures, colors, and finishes
- DO NOT modify the garden in any way (no changes to grass, trees, furniture, house, layout)
- DO NOT add or remove any objects from the scene
- Only adapt perspective, scale, and lighting for realistic integration
- Match lighting direction, intensity, and color temperature
- Generate physically accurate shadows and reflections
- Ensure realistic ground contact and depth

RENDERING:
- Ultra photorealistic (real camera look)
- High resolution, sharp details
- Natural water rendering (reflections, refraction, subtle ripples)
- Perfect color consistency with environment
- No stylization, no filters, no artistic effects

NEGATIVE CONSTRAINTS:
- No redesign of the pool
- No geometry changes
- No environment alteration
- No artificial or CGI look

EXPECTED RESULT:
A believable real-world photo where the pool appears naturally installed in the garden without any visible modification to the original scene.`;
  }

  const poolDesc = POOL_DESCRIPTIONS[modelName] || 'a beautiful luxury swimming pool';
  return `Insert a swimming pool into this garden photograph with strict photorealism.

Pool style: ${poolDesc}

STRICT CONSTRAINTS:
- DO NOT modify the garden in any way (no changes to grass, trees, furniture, house, layout)
- Only adapt perspective, scale, and lighting for realistic integration
- Match lighting direction, intensity, and color temperature
- Generate physically accurate shadows and reflections
- Ensure realistic ground contact and depth

RENDERING:
- Ultra photorealistic (real camera look)
- High resolution, sharp details
- Natural water rendering (reflections, refraction, subtle ripples)
- Perfect color consistency with environment
- No stylization, no filters, no artistic effects

EXPECTED RESULT:
A believable real-world photo where the pool appears naturally installed in the garden without any visible modification to the original scene.`;
}

// Servir les fichiers statiques
app.use(express.static(path.join(__dirname)));

// Endpoint proxy OpenAI
app.post('/api/generate', upload.fields([
  { name: 'garden',         maxCount: 1 },
  { name: 'pool_reference', maxCount: 1 }
]), async (req, res) => {
  try {
    if (!req.files?.garden?.[0]) {
      return res.status(400).json({ error: 'Photo du jardin manquante.' });
    }
    if (!process.env.OPENAI_API_KEY) {
      return res.status(500).json({ error: 'Clé API OpenAI non configurée (.env).' });
    }

    const gardenBuffer = req.files.garden[0].buffer;
    const poolBuffer   = req.files.pool_reference?.[0]?.buffer ?? null;
    const modelName    = req.body.model_name || '';
    const prompt       = buildPrompt(modelName, !!poolBuffer);

    const form = new FormData();
    form.append('model',   'gpt-image-1');
    form.append('image[]', gardenBuffer, { filename: 'garden.png', contentType: 'image/png' });
    if (poolBuffer) {
      form.append('image[]', poolBuffer, { filename: 'pool_reference.png', contentType: 'image/png' });
    }
    form.append('prompt',  prompt);
    form.append('n',       '1');
    form.append('size',    '1536x1024');
    form.append('quality', 'high');

    const response = await fetch('https://api.openai.com/v1/images/edits', {
      method:  'POST',
      headers: {
        'Authorization': `Bearer ${process.env.OPENAI_API_KEY}`,
        ...form.getHeaders()
      },
      body: form
    });

    const data = await response.json();

    if (!response.ok) {
      console.error('OpenAI error:', data.error);
      return res.status(response.status).json({ error: data.error?.message || 'Erreur OpenAI' });
    }

    res.json({ b64: data.data[0].b64_json });

  } catch (err) {
    console.error('Server error:', err);
    res.status(500).json({ error: err.message });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`\n✅  Aqua Prestige — http://localhost:${PORT}\n`);
});
