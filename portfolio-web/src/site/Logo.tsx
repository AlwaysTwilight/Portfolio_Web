// Logos for skills and libraries. Skill names come from the admin panel, so they
// are matched by pattern, most specific first. Files live in public/logos.
// Brand marks belong to their owners; see public/logos/CREDITS.txt.

const BRANDS: [RegExp, string][] = [
  [/langgraph/i, 'langgraph.svg'], [/langchain/i, 'langchain.svg'], [/langfuse/i, 'langfuse.svg'],
  [/claude|anthropic/i, 'claude.svg'], [/\bmcp\b|model context/i, 'mcp.svg'],
  [/openai|whisper|\bgpt/i, 'openai.svg'], [/hugging ?face|sentence.?transformers/i, 'huggingface.svg'],
  [/llama ?(parse|index)/i, 'llamaindex.svg'], [/\bn8n\b/i, 'n8n.svg'],
  [/tensorflow/i, 'tensorflow.svg'], [/pytorch/i, 'pytorch.svg'], [/keras/i, 'keras.svg'],
  [/scikit|sklearn/i, 'scikitlearn.svg'], [/xgboost/i, 'xgboost.png'], [/opencv/i, 'opencv.svg'],
  [/mediapipe/i, 'mediapipe.svg'], [/yolo/i, 'yolo.svg'], [/numpy/i, 'numpy.svg'],
  [/fastapi/i, 'fastapi.svg'], [/flask/i, 'flask.svg'], [/socket\.?io/i, 'socketio.svg'],
  [/redis/i, 'redis.svg'], [/bullmq/i, 'bullmq.png'],
  [/pgvector|postgres/i, 'postgresql.svg'], [/chroma/i, 'chroma.png'], [/mongo/i, 'mongodb.svg'], [/mysql/i, 'mysql.svg'],
  [/docker/i, 'docker.svg'], [/gitlab/i, 'gitlab.svg'], [/^git\b/i, 'git.svg'],
  [/\baws\b|amazon/i, 'aws.svg'], [/azure/i, 'azure.svg'],
  [/next\.?js/i, 'nextjs.svg'], [/typescript/i, 'typescript.svg'], [/^react/i, 'react.svg'], [/python/i, 'python.svg'],
]

// Ideas rather than products: drawn in one style, on a 24px grid.
const CONCEPTS: [RegExp, string][] = [
  [/\brag\b|retrieval/i, 'M5 3h9l4 4v5M5 3v18h6M9 9h5M9 13h2M16.5 19a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5M18.5 18.5 21 21'],
  [/multi.?agent|routing/i, 'M12 8a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5M5.5 21a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5M18.5 21a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5M10.8 7.6 6.8 16M13.2 7.600l4 8.400M8 18.500h8'],
  [/prompt/i, 'M4 5h16v14H4zM8 10l2.5 2.500L8 15M13 15h3'],
  [/judge|eval/i, 'M12 3v18M8 21h8M5 6h14M5 6l-2.5 7a3 3 0 0 0 5 0zM19 6l-2.5 7a3 3 0 0 0 5 0z'],
  [/guard/i, 'M12 3l8 3v6c0 5-3.5 7.5-8 9-4.5-1.5-8-4-8-9V6zM8.5 12l2.5 2.5 4.5-5'],
  [/sandbox/i, 'M12 3l8 4.500v9L12 21l-8-4.500v-9zM4 7.500l8 4.5 8-4.500M12 12v9'],
  [/\bnlp\b|language/i, 'M4 4h16v12h-9l-5 4v-4H4zM8 8.500h8M8 12h5'],
  [/\bcnn\b|vision/i, 'M3 7h9v9H3zM7 7V4h9v9h-4M11 4V2M16 9h5M16 5l5-1M16 12l5 2'],
  [/lstm|attention|\brnn\b/i, 'M4 12a8 8 0 0 1 14-5l2 2M20 4v5h-5M20 12a8 8 0 0 1-14 5l-2-2M4 20v-5h5'],
  [/rest\b|\bapis?\b/i, 'M8 4c-3 0-1 7-5 8 4 1 2 8 5 8M16 4c3 0 1 7 5 8-4 1-2 8-5 8M12 8v.01M12 12v.01M12 16v.01'],
  [/websocket|realtime/i, 'M4 8h15M15 4l4 4-4 4M20 16H5M9 12l-4 4 4 4'],
  [/embedding|vector/i, 'M4 20V4M4 20h16M9 15v.01M12 10v.01M16 13v.01M18 6v.01M8 8v.01M13 16v.01'],
  [/search/i, 'M10.5 18a7.5 7.5 0 1 0 0-15 7.5 7.5 0 0 0 0 15M16 16l5 5M8 9.500h5M8 12.500h3'],
  [/schedul|cpm|dcma/i, 'M4 6h9M8 12h9M12 18h8'],
  [/oauth|auth/i, 'M8 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8M12 12h9M18 12v4'],
]
const FALLBACK = 'M7 7h10v10H7zM10 3v4M14 3v4M10 17v4M14 17v4M3 10h4M3 14h4M17 10h4M17 14h4'

export function Logo({ name }: { name: string }) {
  const brand = BRANDS.find(([re]) => re.test(name))
  if (brand) return <img className={`logo${brand[1] === 'xgboost.png' ? ' logo--wide' : ''}`} src={`/logos/${brand[1]}`} alt="" width={24} height={24} loading="lazy" />
  const path = CONCEPTS.find(([re]) => re.test(name))?.[1] ?? FALLBACK
  return (
    <svg className="logo" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={path} />
    </svg>
  )
}
