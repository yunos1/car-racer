import { buildField, type FieldPlan } from './heightfield'

self.onmessage = ({ data }: MessageEvent<FieldPlan>) => {
  const steps = buildField(data)
  let next = steps.next()
  while (!next.done) next = steps.next()
  const field = next.value
  self.postMessage(field, { transfer: Object.values(field).map(a => a.buffer) })
}
