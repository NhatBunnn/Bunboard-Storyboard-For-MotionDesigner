# Bunboard

**Web-first, Electron-ready storyboard, reference canvas, and audio timeline studio for Motion Designers.**  
*Ứng dụng vẽ storyboard, reference board và ghép timeline âm thanh dành cho Motion Designer (chạy Web & Electron).*

[English](#english) | [Tiếng Việt](#tiếng-việt)

![Bunboard Studio](docs/screenshot.png)

---

## English

### Overview

Bunboard combines a **Reference Board**, a **Storyboard Canvas**, and a **Multi-track Audio & Storyboard Timeline** in a single workspace. It runs in both the browser and as an Electron desktop application with local offline storage.

### Key Features

- **Workspace Modes**: Switch between **Reference**, **Dual View**, and **Storyboard** layouts.
- **Project Hierarchy**: Organize work into **Sequences → Scenes → Shots** with per-shot duration controls.
- **Canvas & Drawing Tools**: Sketch and compose frames with Brush/Pen, shapes, text, image placement, Grid Snap, Guides, and a **Tool Properties** inspector.
- **Media Bin**: Browse, search, and filter (`All`, `Image`, `Audio`, `Video`) media assets; supports watched local `media/` folders in Electron.
- **Audio & Storyboard Timeline**: Sync storyboard shots (`V1 • Storyboard`) with audio tracks (`A1 Dialogue / Main`), markers, snapping, zoom, and playback controls.
- **Import / Export & Backups**: Export and import `.bunboard` project bundles, manage assets, and save/switch profile folders in Electron.
- **Offline Persistence**:
  - **Browser**: Stored locally in IndexedDB (`bunboard-db`).
  - **Electron**: Stored locally in SQLite (`bunboard.sqlite`) + filesystem under the app `userData/BunboardProjects` directory (or a custom profile folder).

### Tech Stack

- **Frontend**: React 18, TypeScript, Vite, Tailwind CSS v4
- **Canvas & Audio**: Konva (`konva`, `react-konva`), WaveSurfer.js (`wavesurfer.js`)
- **Packaging & Desktop**: Electron, JSZip
- **Testing**: Vitest, Testing Library, `fake-indexeddb`

### Getting Started

#### Prerequisites

- [Node.js](https://nodejs.org/) (LTS recommended, includes `npm`)

#### Quick Start (Windows — Recommended)

Just double-click **`START-APP.bat`**. On the first run, it automatically:
1. Installs project dependencies (`npm install`)
2. Installs Electron (`--no-save`) and downloads the Electron binary
3. Builds the app (`npm run build`)
4. Launches Bunboard in Electron (and hides the command prompt window)

#### Manual Setup (All Platforms / CLI)

1. **Install dependencies**:
   ```bash
   npm install
   ```
2. **Run in Browser (Web Dev)**:
   ```bash
   npm run dev
   ```
3. **Run as Desktop App (Electron)**:
   ```bash
   npm install --no-save electron
   npm run build
   npx electron .
   ```
   *(Or run `npm run electron:dev` for live-reload dev mode if `concurrently` and `wait-on` are installed.)*
4. **Build & Verify**:
   ```bash
   npm run build
   npm run typecheck
   npm test
   ```

---

## Tiếng Việt

### Giới thiệu

Bunboard kết hợp **Reference Board**, **Storyboard Canvas** và **Timeline âm thanh & storyboard đa track** trong cùng một không gian làm việc. Ứng dụng có thể chạy trực tiếp trên trình duyệt hoặc dưới dạng phần mềm desktop Electron với khả năng lưu trữ offline hoàn toàn trên máy.

### Tính năng chính

- **Chế độ không gian làm việc**: Chuyển đổi linh hoạt giữa **Reference**, **Dual View** và **Storyboard**.
- **Cấu trúc dự án**: Quản lý theo cấp bậc **Sequences → Scenes → Shots** kèm thời lượng riêng cho từng shot.
- **Công cụ vẽ & dàn khung**: Phác thảo và bố cục frame bằng Brush/Pen, hình khối, chữ, chèn ảnh, Grid Snap, Guides và bảng **Tool Properties**.
- **Media Bin**: Duyệt, tìm kiếm và lọc tài nguyên (`All`, `Image`, `Audio`, `Video`); hỗ trợ tự động theo dõi thư mục `media/` trên máy khi chạy Electron.
- **Timeline Âm thanh & Storyboard**: Đồng bộ các shot (`V1 • Storyboard`) với track âm thanh (`A1 Dialogue / Main`), marker, snap, zoom và điều khiển phát/dừng.
- **Xuất / Nhập & Sao lưu**: Export/Import gói dự án `.bunboard`, quản lý asset và lưu/đổi thư mục Profile trên Electron.
- **Lưu trữ Offline**:
  - **Trình duyệt**: Lưu cục bộ trong IndexedDB (`bunboard-db`).
  - **Electron**: Lưu cục bộ bằng SQLite (`bunboard.sqlite`) + thư mục hệ thống tại `userData/BunboardProjects` (hoặc thư mục Profile tuỳ chọn).

### Công nghệ sử dụng

- **Frontend**: React 18, TypeScript, Vite, Tailwind CSS v4
- **Canvas & Audio**: Konva (`konva`, `react-konva`), WaveSurfer.js (`wavesurfer.js`)
- **Desktop & Đóng gói**: Electron, JSZip
- **Kiểm thử**: Vitest, Testing Library, `fake-indexeddb`

### Hướng dẫn cài đặt & chạy

#### Yêu cầu hệ thống

- [Node.js](https://nodejs.org/) (khuyên dùng bản LTS, đã kèm sẵn `npm`)

#### Chạy nhanh trên Windows (Khuyên dùng)

Chỉ cần nhấn đúp vào **`START-APP.bat`**. Ở lần chạy đầu tiên, file này sẽ tự động làm toàn bộ các bước:
1. Cài đặt các thư viện cần thiết (`npm install`)
2. Cài Electron (`--no-save`) và tải file chạy Electron
3. Build ứng dụng (`npm run build`)
4. Mở Bunboard bằng Electron (và tự ẩn cửa sổ `cmd`)

#### Cài đặt thủ công (Mọi hệ điều hành / CLI)

1. **Cài đặt thư viện**:
   ```bash
   npm install
   ```
2. **Chạy trên trình duyệt (Web Dev)**:
   ```bash
   npm run dev
   ```
3. **Chạy ứng dụng Desktop (Electron)**:
   ```bash
   npm install --no-save electron
   npm run build
   npx electron .
   ```
   *(Hoặc chạy `npm run electron:dev` cho chế độ dev live-reload nếu đã cài `concurrently` và `wait-on`.)*
4. **Build & Kiểm tra**:
   ```bash
   npm run build
   npm run typecheck
   npm test
   ```
