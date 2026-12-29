/// <reference types="vite/client" />
import { dispose } from './art'
import type { Course } from './course'
import { fieldPlan, type HeightField } from './heightfield'
import { Landscape } from './landscape'
import TerrainWorker from './terrain.worker?worker&inline'

// A venue owns static meshes only. Weather, events and physics always come
// from the current Course. Keep the visible venue and at most one spare.
class Venue {
  readonly land: Landscape
  private readonly steps: ReturnType<Landscape['generate']>
  field?: HeightField
  needsField = false
  ready = false
  warmup?: Generator<void>
  constructor(road: Course, quality: number, compact: boolean) {
    this.land = new Landscape(road, quality, compact)
    this.steps = this.land.generate()
  }
  matches(road: Course, quality: number, compact: boolean) {
    const old = this.land.road
    return old.id === road.id && old.reverse === road.reverse && old.fork === road.fork &&
      this.land.quality === quality && this.land.compact === compact
  }
  advance(until: number, loading = false) {
    while (!this.ready) {
      if (this.needsField && loading) return
      const step = this.steps.next(this.needsField ? this.field : undefined)
      if (this.needsField) this.field = undefined
      this.needsField = step.value === 'field'
      this.ready = !!step.done
      if (performance.now() >= until) break
    }
  }
  dispose() {
    // Unfinished scenes have never been uploaded to the GPU.
    if (!this.ready) return
    const { sun, sea, group } = this.land
    sun.shadow.dispose()
    sea.material.uniforms.depthAtlas.value?.dispose()
    dispose(group)
  }
}

export class Venues {
  private active?: Venue
  private spare?: Venue
  private timer?: number
  private complete?: () => void
  private pending?: () => void
  private channel = new MessageChannel()
  private generation = 0
  private worker?: Worker
  private loading?: Venue
  private timeout?: number
  private workerFailed = false

  constructor(private preload: (land: Landscape) => Generator<void>) {
    // Message tasks yield to input and rendering without nested timer delays.
    this.channel.port1.onmessage = e => {
      if (e.data === this.generation) this.pending?.()
    }
  }

  // Only one spare is built at a time. Reuse the worker between completed
  // jobs, but stop a superseded job rather than queuing a second map behind it.
  private stopWorker() {
    clearTimeout(this.timeout)
    this.worker?.terminate()
    this.worker = this.loading = undefined
  }
  private prepareField(venue: Venue) {
    if (this.workerFailed || typeof Worker === 'undefined') return
    const { road, quality, compact } = venue.land
    const finish = (field?: HeightField) => {
      if (venue !== this.loading) return
      clearTimeout(this.timeout)
      this.loading = undefined
      if (this.worker) {
        this.worker.onmessage = this.worker.onmessageerror = this.worker.onerror = null
      }
      if (!field) {
        this.stopWorker()
        this.workerFailed = true
      }
      venue.field = field
      // Wake the builder only if it actually reached the join point.
      if (venue.needsField && this.spare === venue && this.pending && this.timer === undefined)
        this.channel.port2.postMessage(this.generation)
    }
    this.loading = venue
    try {
      const worker = this.worker ??= new TerrainWorker()
      worker.onmessage = e => finish(e.data)
      worker.onmessageerror = () => finish()
      worker.onerror = e => {
        e.preventDefault()
        finish()
      }
      worker.postMessage(fieldPlan(road, quality, compact))
      this.timeout = window.setTimeout(() => finish(), 3000)
    } catch {
      finish()
    }
  }

  cancel() {
    clearTimeout(this.timer)
    this.generation++
    this.pending = undefined
    this.complete = undefined
  }
  // Debounce browsing. Yield between chunks even if the player starts
  // immediately so the menu can still paint, accept changes or go back.
  preview(road: Course, quality: number, compact: boolean) {
    this.cancel()
    if (this.active?.matches(road, quality, compact)) return
    if (this.spare?.matches(road, quality, compact) && this.spare.ready && !this.spare.warmup) return
    const run = () => {
      this.timer = undefined
      if (!this.spare?.matches(road, quality, compact)) {
        if (this.loading) this.stopWorker()
        this.spare?.dispose()
        this.spare = new Venue(road, quality, compact)
        this.prepareField(this.spare)
      }
      const loading = this.loading === this.spare
      const until = performance.now() + (this.complete ? 6 : 3)
      this.spare.advance(until, loading)
      if (loading && this.spare.needsField) return
      // Never hold a requested launch for optional work. The first draw
      // finishes any missing uploads if the player starts during preloading.
      if (this.spare.ready && !this.complete) {
        const warmup = this.spare.warmup ??= this.preload(this.spare.land)
        while (performance.now() < until) {
          if (warmup.next().done) {
            this.spare.warmup = undefined
            this.cancel()
            return
          }
        }
      }
      if (!this.spare.ready || !this.complete) {
        this.channel.port2.postMessage(this.generation)
        return
      }
      const complete = this.complete
      this.cancel()
      complete?.()
    }
    this.pending = run
    this.timer = window.setTimeout(run, 100)
  }
  wait(complete: () => void) {
    if (!this.pending) return false
    if (this.complete) return true
    this.complete = complete
    clearTimeout(this.timer)
    this.generation++
    this.channel.port2.postMessage(this.generation)
    return true
  }
  take(road: Course, quality: number, compact: boolean) {
    this.cancel()
    if (!this.active?.matches(road, quality, compact)) {
      if (this.loading) this.stopWorker()
      const next = this.spare?.matches(road, quality, compact) ? this.spare : undefined
      if (!next) this.spare?.dispose()
      this.spare = this.active
      this.active = next ?? new Venue(road, quality, compact)
      this.active.advance(Infinity)
    }
    this.active.land.attach(road)
    this.active.warmup = undefined
    return this.active.land
  }
}
