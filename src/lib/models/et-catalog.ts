import type { ModelCard, ModelKind } from '@/lib/inference/types';

function m(
  slug: string,
  name: string,
  kind: ModelKind,
  sizeMb: number,
  minRamGb: number,
  path: string,
  extra?: Partial<ModelCard>,
): ModelCard {
  return {
    slug,
    name,
    kind,
    sizeMb,
    minRamGb,
    et: { path, quant: extra?.bits === 'q' ? true : extra?.et?.quant },
    blurb: extra?.blurb,
    bits: extra?.bits,
    unavailableReason: extra?.unavailableReason,
    embedDim: extra?.embedDim,
  };
}

function pair(
  slug: string,
  name: string,
  kind: ModelKind,
  sizeMb: number,
  sizeQ: number,
  ram: number,
  path: string,
  blurb?: string,
): ModelCard[] {
  return [
    m(`${slug}-q`, `${name} quantized`, kind, sizeQ, ram, path, { bits: 'q', blurb, et: { path, quant: true } }),
    m(slug, name, kind, sizeMb, ram, path, { blurb, et: { path, quant: false } }),
  ];
}

export const OCR_LANGUAGES: { code: string; name: string }[] = [
  { code: 'abq', name: 'Abaza' },
  { code: 'ady', name: 'Adyghe' },
  { code: 'af', name: 'Afrikaans' },
  { code: 'ava', name: 'Avar' },
  { code: 'az', name: 'Azerbaijani' },
  { code: 'be', name: 'Belarusian' },
  { code: 'bg', name: 'Bulgarian' },
  { code: 'bs', name: 'Bosnian' },
  { code: 'chSim', name: 'Simplified Chinese' },
  { code: 'che', name: 'Chechen' },
  { code: 'cs', name: 'Czech' },
  { code: 'cy', name: 'Welsh' },
  { code: 'da', name: 'Danish' },
  { code: 'dar', name: 'Dargwa' },
  { code: 'de', name: 'German' },
  { code: 'en', name: 'English' },
  { code: 'es', name: 'Spanish' },
  { code: 'et', name: 'Estonian' },
  { code: 'fr', name: 'French' },
  { code: 'ga', name: 'Irish' },
  { code: 'hr', name: 'Croatian' },
  { code: 'hu', name: 'Hungarian' },
  { code: 'id', name: 'Indonesian' },
  { code: 'inh', name: 'Ingush' },
  { code: 'ic', name: 'Icelandic' },
  { code: 'it', name: 'Italian' },
  { code: 'ja', name: 'Japanese' },
  { code: 'kbd', name: 'Karbadian' },
  { code: 'kn', name: 'Kannada' },
  { code: 'ko', name: 'Korean' },
  { code: 'ku', name: 'Kurdish' },
  { code: 'la', name: 'Latin' },
  { code: 'lbe', name: 'Lak' },
  { code: 'lez', name: 'Lezghian' },
  { code: 'lt', name: 'Lithuanian' },
  { code: 'lv', name: 'Latvian' },
  { code: 'mi', name: 'Maori' },
  { code: 'mn', name: 'Mongolian' },
  { code: 'ms', name: 'Malay' },
  { code: 'mt', name: 'Maltese' },
  { code: 'nl', name: 'Dutch' },
  { code: 'no', name: 'Norwegian' },
  { code: 'oc', name: 'Occitan' },
  { code: 'pi', name: 'Pali' },
  { code: 'pl', name: 'Polish' },
  { code: 'pt', name: 'Portuguese' },
  { code: 'ro', name: 'Romanian' },
  { code: 'ru', name: 'Russian' },
  { code: 'rsCyrillic', name: 'Serbian Cyrillic' },
  { code: 'rsLatin', name: 'Serbian Latin' },
  { code: 'sk', name: 'Slovak' },
  { code: 'sl', name: 'Slovenian' },
  { code: 'sq', name: 'Albanian' },
  { code: 'sv', name: 'Swedish' },
  { code: 'sw', name: 'Swahili' },
  { code: 'tab', name: 'Tabassaran' },
  { code: 'te', name: 'Telugu' },
  { code: 'tjk', name: 'Tajik' },
  { code: 'tl', name: 'Tagalog' },
  { code: 'tr', name: 'Turkish' },
  { code: 'uk', name: 'Ukrainian' },
  { code: 'uz', name: 'Uzbek' },
  { code: 'vi', name: 'Vietnamese' },
];

export const STARTER_MODELS: ModelCard[] = [
  ...pair('lfm2-5-350m', 'LFM2.5 350M', 'llm', 810, 437, 4, 'llm.lfm2_5_350m', 'Small text'),
  ...pair('lfm2-5-1-2b', 'LFM2.5 1.2B Instruct', 'llm', 2494, 1095, 6, 'llm.lfm2_5_1_2b_instruct', 'Instruct chat'),
  ...pair('llama3-2-1b', 'Llama 3.2 1B', 'llm', 2368, 1093, 5, 'llm.llama3_2_1b', 'SpinQuant when quantized'),
  ...pair('llama3-2-3b', 'Llama 3.2 3B', 'llm', 6140, 2445, 8, 'llm.llama3_2_3b', 'SpinQuant when quantized'),
  ...pair('qwen3-0-6b', 'Qwen3 0.6B', 'llm', 1150, 493, 4, 'llm.qwen3_0_6b'),
  ...pair('qwen3-1-7b', 'Qwen3 1.7B', 'llm', 3295, 1254, 6, 'llm.qwen3_1_7b'),
  ...pair('qwen3-4b', 'Qwen3 4B', 'llm', 7686, 2568, 8, 'llm.qwen3_4b'),
  m('qwen3-5-0-8b-q', 'Qwen3.5 0.8B quantized', 'llm', 1360, 4, 'llm.qwen3_5_0_8b', { bits: 'q' }),
  m('qwen3-5-2b-q', 'Qwen3.5 2B quantized', 'llm', 2885, 6, 'llm.qwen3_5_2b', { bits: 'q' }),
  ...pair('qwen2-5-0-5b', 'Qwen2.5 0.5B', 'llm', 950, 405, 4, 'llm.qwen2_5_0_5b'),
  ...pair('qwen2-5-1-5b', 'Qwen2.5 1.5B', 'llm', 2953, 1090, 6, 'llm.qwen2_5_1_5b'),
  ...pair('qwen2-5-3b', 'Qwen2.5 3B', 'llm', 5895, 2002, 8, 'llm.qwen2_5_3b'),
  ...pair('hammer2-0-5b', 'Hammer2.1 0.5B', 'llm', 954, 409, 4, 'llm.hammer2_1_0_5b', 'Tool calling'),
  ...pair('hammer2-1-5b', 'Hammer2.1 1.5B', 'llm', 2957, 1094, 6, 'llm.hammer2_1_1_5b', 'Tool calling'),
  ...pair('hammer2-3b', 'Hammer2.1 3B', 'llm', 5898, 1968, 8, 'llm.hammer2_1_3b', 'Tool calling'),
  ...pair('smollm2-135m', 'SmolLM2 135M', 'llm', 258, 535, 3, 'llm.smollm2_1_135m'),
  ...pair('smollm2-360m', 'SmolLM2 360M', 'llm', 691, 1301, 4, 'llm.smollm2_1_360m'),
  ...pair('smollm2-1-7b', 'SmolLM2 1.7B', 'llm', 3265, 971, 6, 'llm.smollm2_1_1_7b'),
  ...pair('phi-4-mini-4b', 'Phi-4 Mini 4B', 'llm', 7332, 2700, 8, 'llm.phi_4_mini_4b'),
  ...pair('bielik-1-5b', 'Bielik v3 1.5B', 'llm', 3048, 882, 6, 'llm.bielik_v3_0_1_5b'),

  m('lfm2-5-vl-450m-q', 'LFM2.5-VL 450M quantized', 'vlm', 619, 4, 'llm.lfm2_5_vl_450m', { bits: 'q', blurb: 'Default small chat + vision' }),
  m('lfm2-5-vl-1-6b-q', 'LFM2.5-VL 1.6B quantized', 'vlm', 2320, 6, 'llm.lfm2_5_vl_1_6b', { bits: 'q', blurb: 'Chat + vision' }),

  m('whisper-tiny-en', 'Whisper Tiny EN', 'stt', 224, 2, 'speech_to_text.whisper_tiny_en'),
  m('whisper-base-en', 'Whisper Base EN', 'stt', 382, 3, 'speech_to_text.whisper_base_en'),
  m('whisper-small-en', 'Whisper Small EN', 'stt', 1079, 4, 'speech_to_text.whisper_small_en'),
  m('whisper-tiny', 'Whisper Tiny', 'stt', 224, 2, 'speech_to_text.whisper_tiny', { blurb: 'Multilingual' }),
  m('whisper-base', 'Whisper Base', 'stt', 383, 3, 'speech_to_text.whisper_base', { blurb: 'Multilingual' }),
  m('whisper-small', 'Whisper Small', 'stt', 1079, 4, 'speech_to_text.whisper_small', { blurb: 'Multilingual' }),
  m('fsmn-vad', 'FSMN VAD', 'vad', 2, 2, 'vad.fsmn_vad', { blurb: 'Voice activity detection' }),

  m('kokoro-standard-pack', 'Kokoro STANDARD pack', 'tts', 320, 3, 'kokoro.KOKORO_STANDARD', {
    blurb: 'Shared synthesizer for EN/ES/FR/IT/PT/HI voices',
  }),
  m('kokoro-german-pack', 'Kokoro GERMAN pack', 'tts', 320, 3, 'kokoro.KOKORO_GERMAN', { blurb: 'German synthesizer' }),
  m('kokoro-polish-pack', 'Kokoro POLISH pack', 'tts', 320, 3, 'kokoro.KOKORO_POLISH', { blurb: 'Polish synthesizer' }),
  m('kokoro-heart', 'Kokoro Heart (en-US)', 'tts', 330, 3, 'text_to_speech.kokoro.en_us.heart'),
  m('kokoro-river', 'Kokoro River (en-US)', 'tts', 330, 3, 'text_to_speech.kokoro.en_us.river'),
  m('kokoro-sarah', 'Kokoro Sarah (en-US)', 'tts', 330, 3, 'text_to_speech.kokoro.en_us.sarah'),
  m('kokoro-adam', 'Kokoro Adam (en-US)', 'tts', 330, 3, 'text_to_speech.kokoro.en_us.adam'),
  m('kokoro-michael', 'Kokoro Michael (en-US)', 'tts', 330, 3, 'text_to_speech.kokoro.en_us.michael'),
  m('kokoro-santa-us', 'Kokoro Santa (en-US)', 'tts', 330, 3, 'text_to_speech.kokoro.en_us.santa'),
  m('kokoro-emma', 'Kokoro Emma (en-GB)', 'tts', 330, 3, 'text_to_speech.kokoro.en_gb.emma'),
  m('kokoro-daniel', 'Kokoro Daniel (en-GB)', 'tts', 330, 3, 'text_to_speech.kokoro.en_gb.daniel'),
  m('kokoro-siwis', 'Kokoro Siwis (fr)', 'tts', 330, 3, 'text_to_speech.kokoro.fr.siwis'),
  m('kokoro-dora-es', 'Kokoro Dora (es)', 'tts', 330, 3, 'text_to_speech.kokoro.es.dora'),
  m('kokoro-alex', 'Kokoro Alex (es)', 'tts', 330, 3, 'text_to_speech.kokoro.es.alex'),
  m('kokoro-sara', 'Kokoro Sara (it)', 'tts', 330, 3, 'text_to_speech.kokoro.it.sara'),
  m('kokoro-nicola', 'Kokoro Nicola (it)', 'tts', 330, 3, 'text_to_speech.kokoro.it.nicola'),
  m('kokoro-dora-pt', 'Kokoro Dora (pt)', 'tts', 330, 3, 'text_to_speech.kokoro.pt.dora'),
  m('kokoro-santa-pt', 'Kokoro Santa (pt)', 'tts', 330, 3, 'text_to_speech.kokoro.pt.santa'),
  m('kokoro-alpha', 'Kokoro Alpha (hi)', 'tts', 330, 3, 'text_to_speech.kokoro.hi.alpha'),
  m('kokoro-omega', 'Kokoro Omega (hi)', 'tts', 330, 3, 'text_to_speech.kokoro.hi.omega'),
  m('kokoro-psi', 'Kokoro Psi (hi)', 'tts', 330, 3, 'text_to_speech.kokoro.hi.psi'),
  m('kokoro-mateusz', 'Kokoro Mateusz (pl)', 'tts', 330, 3, 'text_to_speech.kokoro.pl.mateusz'),
  m('kokoro-anna', 'Kokoro Anna (de)', 'tts', 330, 3, 'text_to_speech.kokoro.de.anna'),

  m('minilm-l6', 'all-MiniLM-L6-v2', 'embed', 87, 2, 'text_embedding.all_minilm_l6_v2', {
    blurb: '384-d English — use for RAG',
    embedDim: 384,
  }),
  m('mpnet-base', 'all-mpnet-base-v2', 'embed', 419, 3, 'text_embedding.all_mpnet_base_v2', {
    blurb: '768-d English — not for RAG',
    embedDim: 768,
  }),
  m('multi-qa-minilm', 'multi-qa MiniLM', 'embed', 87, 2, 'text_embedding.multi_qa_minilm_l6_cos_v1', {
    blurb: '384-d Q&A — use for RAG',
    embedDim: 384,
  }),
  m('multi-qa-mpnet', 'multi-qa MPNet', 'embed', 419, 3, 'text_embedding.multi_qa_mpnet_base_dot_v1', {
    blurb: '768-d Q&A — not for RAG',
    embedDim: 768,
  }),
  m('paraphrase-minilm', 'Paraphrase MiniLM multilingual q', 'embed', 395, 3, 'text_embedding.paraphrase_multilingual_minilm_l12_v2', {
    blurb: '384-d multilingual — use for RAG',
    embedDim: 384,
  }),
  m('clip-text', 'CLIP ViT-B/32 text', 'embed', 244, 3, 'text_embedding.clip_vit_base_patch32_text', {
    blurb: '512-d CLIP text — not for RAG',
    embedDim: 512,
  }),
  ...pair('clip-image', 'CLIP ViT-B/32 image', 'imageEmbed', 335, 92, 3, 'image_embedding.clip_vit_base_patch32_image'),

  ...pair('efficientnet-v2-s', 'EfficientNet V2-S', 'classify', 82, 22, 3, 'classification.efficientnet_v2_s', 'ImageNet'),
  m('ssdlite-320', 'SSDLite 320 MobileNet V3', 'detect', 13, 3, 'object_detection.ssdlite_320_mobilenet_v3_large'),
  m('rf-detr-nano', 'RF-DETR Nano', 'detect', 106, 4, 'object_detection.rf_detr_nano'),
  m('yolo26n', 'YOLO26n', 'detect', 10, 3, 'object_detection.yolo26n'),
  m('yolo26s', 'YOLO26s', 'detect', 37, 4, 'object_detection.yolo26s'),
  m('yolo26m', 'YOLO26m', 'detect', 79, 5, 'object_detection.yolo26m'),
  m('yolo26l', 'YOLO26l', 'detect', 95, 6, 'object_detection.yolo26l'),
  m('yolo26x', 'YOLO26x', 'detect', 213, 8, 'object_detection.yolo26x'),
  m('yolo26n-seg', 'YOLO26n seg', 'instanceSeg', 11, 3, 'instance_segmentation.yolo26n'),
  m('yolo26s-seg', 'YOLO26s seg', 'instanceSeg', 40, 4, 'instance_segmentation.yolo26s'),
  m('yolo26m-seg', 'YOLO26m seg', 'instanceSeg', 91, 5, 'instance_segmentation.yolo26m'),
  m('yolo26l-seg', 'YOLO26l seg', 'instanceSeg', 108, 6, 'instance_segmentation.yolo26l'),
  m('yolo26x-seg', 'YOLO26x seg', 'instanceSeg', 241, 8, 'instance_segmentation.yolo26x'),
  m('rf-detr-nano-seg', 'RF-DETR Nano seg', 'instanceSeg', 118, 4, 'instance_segmentation.rf_detr_nano'),
  m('fastsam-s', 'FastSAM-S', 'instanceSeg', 45, 4, 'instance_segmentation.fastsam_s'),
  m('fastsam-x', 'FastSAM-X', 'instanceSeg', 276, 8, 'instance_segmentation.fastsam_x'),
  m('yolo26n-pose', 'YOLO26n pose', 'pose', 12, 3, 'pose_estimation.yolo26n'),
  ...pair('deeplab-mobilenet', 'DeepLab v3 MobileNet V3', 'semanticSeg', 42, 11, 3, 'semantic_segmentation.deeplab_v3_mobilenet_v3_large'),
  ...pair('deeplab-resnet50', 'DeepLab v3 ResNet50', 'semanticSeg', 160, 40, 4, 'semantic_segmentation.deeplab_v3_resnet50'),
  ...pair('deeplab-resnet101', 'DeepLab v3 ResNet101', 'semanticSeg', 233, 59, 5, 'semantic_segmentation.deeplab_v3_resnet101'),
  ...pair('fcn-resnet50', 'FCN ResNet50', 'semanticSeg', 135, 34, 4, 'semantic_segmentation.fcn_resnet50'),
  ...pair('fcn-resnet101', 'FCN ResNet101', 'semanticSeg', 207, 52, 5, 'semantic_segmentation.fcn_resnet101'),
  ...pair('lraspp-mobilenet', 'LRASPP MobileNet V3', 'semanticSeg', 12, 3, 3, 'semantic_segmentation.lraspp_mobilenet_v3_large'),
  m('selfie-seg', 'Selfie segmentation', 'semanticSeg', 8, 2, 'semantic_segmentation.selfie_segmentation'),
  ...pair('style-candy', 'Style Candy', 'style', 20, 8, 3, 'style_transfer.candy'),
  ...pair('style-mosaic', 'Style Mosaic', 'style', 20, 8, 3, 'style_transfer.mosaic'),
  ...pair('style-rain', 'Style Rain Princess', 'style', 20, 8, 3, 'style_transfer.rain_princess'),
  ...pair('style-udnie', 'Style Udnie', 'style', 20, 8, 3, 'style_transfer.udnie'),
  m('ocr-craft', 'OCR CRAFT', 'ocr', 25, 3, 'ocr.craft', { blurb: 'Pick language on run; all OCR_* alphabets' }),
  m('ocr-vertical', 'Vertical OCR', 'verticalOcr', 25, 3, 'ocr.craft', { blurb: 'JA/KO/ZH-style vertical' }),
  m('privacy-openai', 'Privacy filter OpenAI', 'privacy', 40, 3, 'privacy_filter.openai'),
  m('privacy-nemotron', 'Privacy filter Nemotron', 'privacy', 40, 3, 'privacy_filter.nemotron'),
  m('bk-sdm-256', 'BK-SDM Tiny 256', 't2i', 400, 5, 'image_generation.bk_sdm_tiny_vpred_256'),
  m('bk-sdm-512', 'BK-SDM Tiny 512', 't2i', 400, 6, 'image_generation.bk_sdm_tiny_vpred_512'),
  m('tokenizer-lfm25-vl', 'LFM2.5-VL tokenizer', 'tokenizer', 5, 2, 'llm.lfm2_5_vl_450m', {
    bits: 'q',
    blurb: 'Token counts for chat debug',
  }),
  m('raw-efficientnet', 'Raw EfficientNet V2-S (tensor)', 'raw', 82, 3, 'classification.efficientnet_v2_s', {
    blurb: 'ExecutorchModule + ImageNet mean/std',
  }),
].map((card) => {
  if (card.et && !card.et.path) delete card.et;
  if (card.bits === 'q' && card.et) card.et.quant = true;
  if (card.bits !== 'q' && card.et && card.et.quant !== true) card.et.quant = false;
  return card;
});

export function resolveEtConfig(card: ModelCard, opts?: { language?: string }): unknown {
  if (!card.et?.path) return null;
  const et = require('react-native-executorch') as typeof import('react-native-executorch');
  if (card.et.path === 'kokoro.KOKORO_STANDARD') return et.KOKORO_STANDARD;
  if (card.et.path === 'kokoro.KOKORO_GERMAN') return et.KOKORO_GERMAN;
  if (card.et.path === 'kokoro.KOKORO_POLISH') return et.KOKORO_POLISH;
  const parts = card.et.path.split('.');
  let cur: unknown = et.models;
  for (const p of parts) {
    if (cur && typeof cur === 'object' && p in cur) cur = (cur as Record<string, unknown>)[p];
    else return null;
  }
  if (typeof cur === 'function') {
    const callOpts: { quant?: boolean; language?: string } = {};
    if (card.et.quant === true) callOpts.quant = true;
    if (card.et.quant === false) callOpts.quant = false;
    if (card.kind === 'ocr' || card.kind === 'verticalOcr') {
      return (cur as (o: { language: string }) => unknown)({ language: opts?.language ?? 'en' });
    }
    return (cur as (o?: { quant?: boolean }) => unknown)(callOpts);
  }
  return cur;
}

export function collectHttpSources(value: unknown, out: string[] = []): string[] {
  if (typeof value === 'string' && /^https?:\/\//.test(value)) out.push(value);
  else if (Array.isArray(value)) value.forEach((v) => collectHttpSources(v, out));
  else if (value && typeof value === 'object') {
    for (const v of Object.values(value as Record<string, unknown>)) collectHttpSources(v, out);
  }
  return out;
}
