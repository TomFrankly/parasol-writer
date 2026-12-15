// The parts of the File System Access API that TypeScript's DOM types leave out (Chromium only).
interface FileSystemHandlePermissionDescriptor {
	mode?: 'read' | 'readwrite'
}
interface FileSystemHandle {
	queryPermission?(d?: FileSystemHandlePermissionDescriptor): Promise<PermissionState>
	requestPermission?(d?: FileSystemHandlePermissionDescriptor): Promise<PermissionState>
	move?(parent: FileSystemDirectoryHandle, name: string): Promise<void>
	move?(name: string): Promise<void>
}
interface FileSystemDirectoryHandle {
	entries(): AsyncIterableIterator<[string, FileSystemDirectoryHandle | FileSystemFileHandle]>
}
interface Window {
	showDirectoryPicker?(options?: { id?: string; mode?: 'read' | 'readwrite'; startIn?: string }): Promise<FileSystemDirectoryHandle>
	launchQueue?: { setConsumer(fn: (params: { files: FileSystemFileHandle[] }) => void): void }
}
