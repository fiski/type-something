import data from './prompts.json'

export const CATEGORIES = ['question', 'memory', 'observation', 'imagine', 'gratitude', 'opinion'] as const
export type Category = (typeof CATEGORIES)[number]

export const CATEGORY_LABELS: Record<Category, string> = {
  question: 'Questions',
  memory: 'Memories',
  observation: 'Observations',
  imagine: 'Imagine',
  gratitude: 'Gratitude',
  opinion: 'Opinions',
}

export type Prompt = { id: string; category: Category; text: string }

export const PROMPTS = data as Prompt[]

export function getPrompt(id: string): Prompt | undefined {
  return PROMPTS.find((p) => p.id === id)
}

function localDateKey(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

function djb2(s: string): number {
  let h = 5381
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0
  return h
}

export function promptOfTheDay(date: Date, prompts: Prompt[] = PROMPTS): Prompt {
  return prompts[djb2(localDateKey(date)) % prompts.length]
}

function pick(list: Prompt[], rng: () => number): Prompt {
  return list[Math.floor(rng() * list.length)]
}

export function newPrompt(currentId: string | undefined, rng: () => number = Math.random, prompts: Prompt[] = PROMPTS): Prompt {
  const others = prompts.filter((p) => p.id !== currentId)
  return pick(others.length > 0 ? others : prompts, rng)
}

export function similarPrompt(currentId: string | undefined, rng: () => number = Math.random, prompts: Prompt[] = PROMPTS): Prompt {
  const current = prompts.find((p) => p.id === currentId)
  const sameCategory = current ? prompts.filter((p) => p.category === current.category && p.id !== current.id) : []
  return sameCategory.length > 0 ? pick(sameCategory, rng) : newPrompt(currentId, rng, prompts)
}
