import { exportProfile, importProfile } from './save'

// The browser grants a directory handle only after a user gesture. Read
// one named JSON file, never enumerate the user's other files. A sync drive
// handles transport. No folder handle is retained after the page closes.
const filename = 'Cruise-Horizon.json'
type PickerWindow = Window & {
  showDirectoryPicker?: (options: { mode: 'readwrite' }) => Promise<FileSystemDirectoryHandle>
}
export const folderSupported = () => !!(window as PickerWindow).showDirectoryPicker
export class FolderSync {
  private directory?: FileSystemDirectoryHandle
  private previous: string | null = null
  get connected() {
    return !!this.directory
  }
  disconnect() {
    this.directory = undefined
    this.previous = null
  }
  private async read(directory: FileSystemDirectoryHandle) {
    try {
      const handle = await directory.getFileHandle(filename)
      return await (await handle.getFile()).text()
    } catch (error) {
      if (error instanceof DOMException && error.name === 'NotFoundError') return null
      throw error
    }
  }
  async choose() {
    const directory = await (window as PickerWindow).showDirectoryPicker!({ mode: 'readwrite' })
    this.previous = await this.read(directory)
    this.directory = directory
    return this.previous === null ? '已连接，首次写入将创建存档。' : '已有同步存档，可读取或写入。'
  }
  async pull() {
    const text = await this.read(this.directory!)
    if (text === null) return '文件夹内没有同步存档。'
    if (!window.confirm('用同步文件替换本机进度？可先导出本机存档。')) return '已取消读取。'
    if (!importProfile(text)) return '读取失败，已保留本机进度。'
    this.previous = text
    return '已读取同步存档。'
  }
  async push() {
    const directory = this.directory!
    const before = await this.read(directory)
    if (before !== this.previous) return '同步文件已在其他位置更改。请先读取或重新选择文件夹。'
    if (before !== null && !window.confirm('用本机进度覆盖同步文件 Cruise-Horizon.json？'))
      return '已取消写入。'
    const text = exportProfile()
    const handle = await directory.getFileHandle(filename, { create: true })
    const stream = await handle.createWritable()
    try {
      // Recheck after acquiring the writable stream, including time spent
      // in the confirmation dialog. close() publishes the staged file.
      if ((await this.read(directory)) !== (before ?? '')) {
        await stream.abort()
        return '同步文件已更改，已停止写入。'
      }
      await stream.write(text)
      await stream.close()
    } catch (error) {
      await stream.abort().catch(() => {})
      throw error
    }
    this.previous = text
    return '已写入同步文件。'
  }
}
export const folder = new FolderSync()
