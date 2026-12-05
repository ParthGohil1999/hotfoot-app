/** On-device vision extras live on Models. Tools does not catalog these ids. */
export const ET_SEED_TOOLS = [
  {
    id: 'et-classify',
    name: 'classify_image',
    description: 'Classify an on-device image with EfficientNet. Pass image as a file path.',
  },
  {
    id: 'et-detect',
    name: 'detect_objects',
    description: 'Detect objects (YOLO/RF-DETR/SSD). Pass image path.',
  },
  {
    id: 'et-instance',
    name: 'segment_instances',
    description: 'Instance segmentation. Optional x,y point, box JSON, or text to select a mask.',
  },
  {
    id: 'et-semantic',
    name: 'segment_semantics',
    description: 'Semantic segmentation of an image path.',
  },
  {
    id: 'et-pose',
    name: 'estimate_pose',
    description: 'Estimate human pose keypoints on an image path.',
  },
  {
    id: 'et-style',
    name: 'style_transfer',
    description: 'Apply a style-transfer model to an image path. Returns a preview URI.',
  },
  {
    id: 'et-ocr',
    name: 'ocr_image',
    description: 'Read text in an image. Optional language code (en, ja, ko, chSim, …).',
  },
  {
    id: 'et-ocr-v',
    name: 'ocr_vertical',
    description: 'Vertical OCR for JA/KO/ZH-style text. Pass image and optional language.',
  },
  {
    id: 'et-t2i',
    name: 'generate_image',
    description: 'Generate an image from a text prompt with BK-SDM. Pass input as the prompt.',
  },
  {
    id: 'et-embed-img',
    name: 'embed_image',
    description: 'CLIP image embedding for a file path.',
  },
  {
    id: 'et-pii',
    name: 'redact_pii',
    description: 'Detect PII spans in text with the privacy filter. Pass input as the string.',
  },
] as const;
