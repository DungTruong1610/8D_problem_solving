import analyses from './d4-analysis.json'

export function retailD4(id: string) {
  const entry = analyses[id as keyof typeof analyses]
  const categories = ['Man', 'Machine', 'Method', 'Material', 'Measurement', 'Environment'] as const
  if (!entry || entry.fiveWhy.length !== 5 || entry.fiveWhy.some(row => !row.why.trim() || !row.answer.trim()) ||
      categories.some(category => !entry.ishikawa[category]?.trim())) {
    throw new Error('Incomplete retail D4 analysis: ' + id)
  }
  // Open hypotheses remain unconfirmed until a reviewer marks the cause.
  const fiveWhy = entry.fiveWhy.map((row, i) => ({ ...row, step: i+1, isRootCause: false }))
  const ishikawaBoard = categories.map(category => ({
    category, finding: entry.ishikawa[category], isRootCause: false, source: 'proposed',
  }))
  return {
    fiveWhy, ishikawaBoard,
    sourceFields: {
      fiveWhyChain: fiveWhy.map(row => ({stepNo:row.step, question:row.why, answer:row.answer})),
      causesIshikawa: ishikawaBoard.map(row => ({category:row.category, description:row.finding, isRootCause:false, source:row.source})),
    },
  }
}
