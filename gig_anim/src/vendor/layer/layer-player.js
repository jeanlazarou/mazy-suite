var __defProp = Object.defineProperty;
var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
var __publicField = (obj, key, value) => __defNormalProp(obj, typeof key !== "symbol" ? key + "" : key, value);
(() => {
  const enosys = () => {
    const err = new Error("not implemented");
    err.code = "ENOSYS";
    return err;
  };
  if (!globalThis.fs) {
    let outputBuf = "";
    globalThis.fs = {
      constants: { O_WRONLY: -1, O_RDWR: -1, O_CREAT: -1, O_TRUNC: -1, O_APPEND: -1, O_EXCL: -1, O_DIRECTORY: -1 },
      // unused
      writeSync(fd, buf) {
        outputBuf += decoder.decode(buf);
        const nl = outputBuf.lastIndexOf("\n");
        if (nl != -1) {
          console.log(outputBuf.substring(0, nl));
          outputBuf = outputBuf.substring(nl + 1);
        }
        return buf.length;
      },
      write(fd, buf, offset, length, position, callback) {
        if (offset !== 0 || length !== buf.length || position !== null) {
          callback(enosys());
          return;
        }
        const n = this.writeSync(fd, buf);
        callback(null, n);
      },
      chmod(path, mode, callback) {
        callback(enosys());
      },
      chown(path, uid, gid, callback) {
        callback(enosys());
      },
      close(fd, callback) {
        callback(enosys());
      },
      fchmod(fd, mode, callback) {
        callback(enosys());
      },
      fchown(fd, uid, gid, callback) {
        callback(enosys());
      },
      fstat(fd, callback) {
        callback(enosys());
      },
      fsync(fd, callback) {
        callback(null);
      },
      ftruncate(fd, length, callback) {
        callback(enosys());
      },
      lchown(path, uid, gid, callback) {
        callback(enosys());
      },
      link(path, link, callback) {
        callback(enosys());
      },
      lstat(path, callback) {
        callback(enosys());
      },
      mkdir(path, perm, callback) {
        callback(enosys());
      },
      open(path, flags, mode, callback) {
        callback(enosys());
      },
      read(fd, buffer, offset, length, position, callback) {
        callback(enosys());
      },
      readdir(path, callback) {
        callback(enosys());
      },
      readlink(path, callback) {
        callback(enosys());
      },
      rename(from, to, callback) {
        callback(enosys());
      },
      rmdir(path, callback) {
        callback(enosys());
      },
      stat(path, callback) {
        callback(enosys());
      },
      symlink(path, link, callback) {
        callback(enosys());
      },
      truncate(path, length, callback) {
        callback(enosys());
      },
      unlink(path, callback) {
        callback(enosys());
      },
      utimes(path, atime, mtime, callback) {
        callback(enosys());
      }
    };
  }
  if (!globalThis.process) {
    globalThis.process = {
      getuid() {
        return -1;
      },
      getgid() {
        return -1;
      },
      geteuid() {
        return -1;
      },
      getegid() {
        return -1;
      },
      getgroups() {
        throw enosys();
      },
      pid: -1,
      ppid: -1,
      umask() {
        throw enosys();
      },
      cwd() {
        throw enosys();
      },
      chdir() {
        throw enosys();
      }
    };
  }
  if (!globalThis.path) {
    globalThis.path = {
      resolve(...pathSegments) {
        return pathSegments.join("/");
      }
    };
  }
  if (!globalThis.crypto) {
    throw new Error("globalThis.crypto is not available, polyfill required (crypto.getRandomValues only)");
  }
  if (!globalThis.performance) {
    throw new Error("globalThis.performance is not available, polyfill required (performance.now only)");
  }
  if (!globalThis.TextEncoder) {
    throw new Error("globalThis.TextEncoder is not available, polyfill required");
  }
  if (!globalThis.TextDecoder) {
    throw new Error("globalThis.TextDecoder is not available, polyfill required");
  }
  const encoder = new TextEncoder("utf-8");
  const decoder = new TextDecoder("utf-8");
  globalThis.Go = class {
    constructor() {
      this.argv = ["js"];
      this.env = {};
      this.exit = (code) => {
        if (code !== 0) {
          console.warn("exit code:", code);
        }
      };
      this._exitPromise = new Promise((resolve) => {
        this._resolveExitPromise = resolve;
      });
      this._pendingEvent = null;
      this._scheduledTimeouts = /* @__PURE__ */ new Map();
      this._nextCallbackTimeoutID = 1;
      const setInt64 = (addr, v) => {
        this.mem.setUint32(addr + 0, v, true);
        this.mem.setUint32(addr + 4, Math.floor(v / 4294967296), true);
      };
      const getInt64 = (addr) => {
        const low = this.mem.getUint32(addr + 0, true);
        const high = this.mem.getInt32(addr + 4, true);
        return low + high * 4294967296;
      };
      const loadValue = (addr) => {
        const f = this.mem.getFloat64(addr, true);
        if (f === 0) {
          return void 0;
        }
        if (!isNaN(f)) {
          return f;
        }
        const id = this.mem.getUint32(addr, true);
        return this._values[id];
      };
      const storeValue = (addr, v) => {
        const nanHead = 2146959360;
        if (typeof v === "number" && v !== 0) {
          if (isNaN(v)) {
            this.mem.setUint32(addr + 4, nanHead, true);
            this.mem.setUint32(addr, 0, true);
            return;
          }
          this.mem.setFloat64(addr, v, true);
          return;
        }
        if (v === void 0) {
          this.mem.setFloat64(addr, 0, true);
          return;
        }
        let id = this._ids.get(v);
        if (id === void 0) {
          id = this._idPool.pop();
          if (id === void 0) {
            id = this._values.length;
          }
          this._values[id] = v;
          this._goRefCounts[id] = 0;
          this._ids.set(v, id);
        }
        this._goRefCounts[id]++;
        let typeFlag = 0;
        switch (typeof v) {
          case "object":
            if (v !== null) {
              typeFlag = 1;
            }
            break;
          case "string":
            typeFlag = 2;
            break;
          case "symbol":
            typeFlag = 3;
            break;
          case "function":
            typeFlag = 4;
            break;
        }
        this.mem.setUint32(addr + 4, nanHead | typeFlag, true);
        this.mem.setUint32(addr, id, true);
      };
      const loadSlice = (addr) => {
        const array = getInt64(addr + 0);
        const len = getInt64(addr + 8);
        return new Uint8Array(this._inst.exports.mem.buffer, array, len);
      };
      const loadSliceOfValues = (addr) => {
        const array = getInt64(addr + 0);
        const len = getInt64(addr + 8);
        const a = new Array(len);
        for (let i = 0; i < len; i++) {
          a[i] = loadValue(array + i * 8);
        }
        return a;
      };
      const loadString = (addr) => {
        const saddr = getInt64(addr + 0);
        const len = getInt64(addr + 8);
        return decoder.decode(new DataView(this._inst.exports.mem.buffer, saddr, len));
      };
      const testCallExport = (a, b) => {
        this._inst.exports.testExport0();
        return this._inst.exports.testExport(a, b);
      };
      const timeOrigin = Date.now() - performance.now();
      this.importObject = {
        _gotest: {
          add: (a, b) => a + b,
          callExport: testCallExport
        },
        gojs: {
          // Go's SP does not change as long as no Go code is running. Some operations (e.g. calls, getters and setters)
          // may synchronously trigger a Go event handler. This makes Go code get executed in the middle of the imported
          // function. A goroutine can switch to a new stack if the current stack is too small (see morestack function).
          // This changes the SP, thus we have to update the SP used by the imported function.
          // func wasmExit(code int32)
          "runtime.wasmExit": (sp) => {
            sp >>>= 0;
            const code = this.mem.getInt32(sp + 8, true);
            this.exited = true;
            delete this._inst;
            delete this._values;
            delete this._goRefCounts;
            delete this._ids;
            delete this._idPool;
            this.exit(code);
          },
          // func wasmWrite(fd uintptr, p unsafe.Pointer, n int32)
          "runtime.wasmWrite": (sp) => {
            sp >>>= 0;
            const fd = getInt64(sp + 8);
            const p = getInt64(sp + 16);
            const n = this.mem.getInt32(sp + 24, true);
            fs.writeSync(fd, new Uint8Array(this._inst.exports.mem.buffer, p, n));
          },
          // func resetMemoryDataView()
          "runtime.resetMemoryDataView": (sp) => {
            this.mem = new DataView(this._inst.exports.mem.buffer);
          },
          // func nanotime1() int64
          "runtime.nanotime1": (sp) => {
            sp >>>= 0;
            setInt64(sp + 8, (timeOrigin + performance.now()) * 1e6);
          },
          // func walltime() (sec int64, nsec int32)
          "runtime.walltime": (sp) => {
            sp >>>= 0;
            const msec = (/* @__PURE__ */ new Date()).getTime();
            setInt64(sp + 8, msec / 1e3);
            this.mem.setInt32(sp + 16, msec % 1e3 * 1e6, true);
          },
          // func scheduleTimeoutEvent(delay int64) int32
          "runtime.scheduleTimeoutEvent": (sp) => {
            sp >>>= 0;
            const id = this._nextCallbackTimeoutID;
            this._nextCallbackTimeoutID++;
            this._scheduledTimeouts.set(id, setTimeout(
              () => {
                this._resume();
                while (this._scheduledTimeouts.has(id)) {
                  console.warn("scheduleTimeoutEvent: missed timeout event");
                  this._resume();
                }
              },
              getInt64(sp + 8)
            ));
            this.mem.setInt32(sp + 16, id, true);
          },
          // func clearTimeoutEvent(id int32)
          "runtime.clearTimeoutEvent": (sp) => {
            sp >>>= 0;
            const id = this.mem.getInt32(sp + 8, true);
            clearTimeout(this._scheduledTimeouts.get(id));
            this._scheduledTimeouts.delete(id);
          },
          // func getRandomData(r []byte)
          "runtime.getRandomData": (sp) => {
            sp >>>= 0;
            crypto.getRandomValues(loadSlice(sp + 8));
          },
          // func finalizeRef(v ref)
          "syscall/js.finalizeRef": (sp) => {
            sp >>>= 0;
            const id = this.mem.getUint32(sp + 8, true);
            this._goRefCounts[id]--;
            if (this._goRefCounts[id] === 0) {
              const v = this._values[id];
              this._values[id] = null;
              this._ids.delete(v);
              this._idPool.push(id);
            }
          },
          // func stringVal(value string) ref
          "syscall/js.stringVal": (sp) => {
            sp >>>= 0;
            storeValue(sp + 24, loadString(sp + 8));
          },
          // func valueGet(v ref, p string) ref
          "syscall/js.valueGet": (sp) => {
            sp >>>= 0;
            const result = Reflect.get(loadValue(sp + 8), loadString(sp + 16));
            sp = this._inst.exports.getsp() >>> 0;
            storeValue(sp + 32, result);
          },
          // func valueSet(v ref, p string, x ref)
          "syscall/js.valueSet": (sp) => {
            sp >>>= 0;
            Reflect.set(loadValue(sp + 8), loadString(sp + 16), loadValue(sp + 32));
          },
          // func valueDelete(v ref, p string)
          "syscall/js.valueDelete": (sp) => {
            sp >>>= 0;
            Reflect.deleteProperty(loadValue(sp + 8), loadString(sp + 16));
          },
          // func valueIndex(v ref, i int) ref
          "syscall/js.valueIndex": (sp) => {
            sp >>>= 0;
            storeValue(sp + 24, Reflect.get(loadValue(sp + 8), getInt64(sp + 16)));
          },
          // valueSetIndex(v ref, i int, x ref)
          "syscall/js.valueSetIndex": (sp) => {
            sp >>>= 0;
            Reflect.set(loadValue(sp + 8), getInt64(sp + 16), loadValue(sp + 24));
          },
          // func valueCall(v ref, m string, args []ref) (ref, bool)
          "syscall/js.valueCall": (sp) => {
            sp >>>= 0;
            try {
              const v = loadValue(sp + 8);
              const m = Reflect.get(v, loadString(sp + 16));
              const args = loadSliceOfValues(sp + 32);
              const result = Reflect.apply(m, v, args);
              sp = this._inst.exports.getsp() >>> 0;
              storeValue(sp + 56, result);
              this.mem.setUint8(sp + 64, 1);
            } catch (err) {
              sp = this._inst.exports.getsp() >>> 0;
              storeValue(sp + 56, err);
              this.mem.setUint8(sp + 64, 0);
            }
          },
          // func valueInvoke(v ref, args []ref) (ref, bool)
          "syscall/js.valueInvoke": (sp) => {
            sp >>>= 0;
            try {
              const v = loadValue(sp + 8);
              const args = loadSliceOfValues(sp + 16);
              const result = Reflect.apply(v, void 0, args);
              sp = this._inst.exports.getsp() >>> 0;
              storeValue(sp + 40, result);
              this.mem.setUint8(sp + 48, 1);
            } catch (err) {
              sp = this._inst.exports.getsp() >>> 0;
              storeValue(sp + 40, err);
              this.mem.setUint8(sp + 48, 0);
            }
          },
          // func valueNew(v ref, args []ref) (ref, bool)
          "syscall/js.valueNew": (sp) => {
            sp >>>= 0;
            try {
              const v = loadValue(sp + 8);
              const args = loadSliceOfValues(sp + 16);
              const result = Reflect.construct(v, args);
              sp = this._inst.exports.getsp() >>> 0;
              storeValue(sp + 40, result);
              this.mem.setUint8(sp + 48, 1);
            } catch (err) {
              sp = this._inst.exports.getsp() >>> 0;
              storeValue(sp + 40, err);
              this.mem.setUint8(sp + 48, 0);
            }
          },
          // func valueLength(v ref) int
          "syscall/js.valueLength": (sp) => {
            sp >>>= 0;
            setInt64(sp + 16, parseInt(loadValue(sp + 8).length));
          },
          // valuePrepareString(v ref) (ref, int)
          "syscall/js.valuePrepareString": (sp) => {
            sp >>>= 0;
            const str = encoder.encode(String(loadValue(sp + 8)));
            storeValue(sp + 16, str);
            setInt64(sp + 24, str.length);
          },
          // valueLoadString(v ref, b []byte)
          "syscall/js.valueLoadString": (sp) => {
            sp >>>= 0;
            const str = loadValue(sp + 8);
            loadSlice(sp + 16).set(str);
          },
          // func valueInstanceOf(v ref, t ref) bool
          "syscall/js.valueInstanceOf": (sp) => {
            sp >>>= 0;
            this.mem.setUint8(sp + 24, loadValue(sp + 8) instanceof loadValue(sp + 16) ? 1 : 0);
          },
          // func copyBytesToGo(dst []byte, src ref) (int, bool)
          "syscall/js.copyBytesToGo": (sp) => {
            sp >>>= 0;
            const dst = loadSlice(sp + 8);
            const src = loadValue(sp + 32);
            if (!(src instanceof Uint8Array || src instanceof Uint8ClampedArray)) {
              this.mem.setUint8(sp + 48, 0);
              return;
            }
            const toCopy = src.subarray(0, dst.length);
            dst.set(toCopy);
            setInt64(sp + 40, toCopy.length);
            this.mem.setUint8(sp + 48, 1);
          },
          // func copyBytesToJS(dst ref, src []byte) (int, bool)
          "syscall/js.copyBytesToJS": (sp) => {
            sp >>>= 0;
            const dst = loadValue(sp + 8);
            const src = loadSlice(sp + 16);
            if (!(dst instanceof Uint8Array || dst instanceof Uint8ClampedArray)) {
              this.mem.setUint8(sp + 48, 0);
              return;
            }
            const toCopy = src.subarray(0, dst.length);
            dst.set(toCopy);
            setInt64(sp + 40, toCopy.length);
            this.mem.setUint8(sp + 48, 1);
          },
          "debug": (value) => {
            console.log(value);
          }
        }
      };
    }
    async run(instance) {
      if (!(instance instanceof WebAssembly.Instance)) {
        throw new Error("Go.run: WebAssembly.Instance expected");
      }
      this._inst = instance;
      this.mem = new DataView(this._inst.exports.mem.buffer);
      this._values = [
        // JS values that Go currently has references to, indexed by reference id
        NaN,
        0,
        null,
        true,
        false,
        globalThis,
        this
      ];
      this._goRefCounts = new Array(this._values.length).fill(Infinity);
      this._ids = /* @__PURE__ */ new Map([
        // mapping from JS values to reference ids
        [0, 1],
        [null, 2],
        [true, 3],
        [false, 4],
        [globalThis, 5],
        [this, 6]
      ]);
      this._idPool = [];
      this.exited = false;
      let offset = 4096;
      const strPtr = (str) => {
        const ptr = offset;
        const bytes = encoder.encode(str + "\0");
        new Uint8Array(this.mem.buffer, offset, bytes.length).set(bytes);
        offset += bytes.length;
        if (offset % 8 !== 0) {
          offset += 8 - offset % 8;
        }
        return ptr;
      };
      const argc = this.argv.length;
      const argvPtrs = [];
      this.argv.forEach((arg) => {
        argvPtrs.push(strPtr(arg));
      });
      argvPtrs.push(0);
      const keys = Object.keys(this.env).sort();
      keys.forEach((key) => {
        argvPtrs.push(strPtr(`${key}=${this.env[key]}`));
      });
      argvPtrs.push(0);
      const argv = offset;
      argvPtrs.forEach((ptr) => {
        this.mem.setUint32(offset, ptr, true);
        this.mem.setUint32(offset + 4, 0, true);
        offset += 8;
      });
      const wasmMinDataAddr = 4096 + 8192;
      if (offset >= wasmMinDataAddr) {
        throw new Error("total length of command line and environment variables exceeds limit");
      }
      this._inst.exports.run(argc, argv);
      if (this.exited) {
        this._resolveExitPromise();
      }
      await this._exitPromise;
    }
    _resume() {
      if (this.exited) {
        throw new Error("Go program has already exited");
      }
      this._inst.exports.resume();
      if (this.exited) {
        this._resolveExitPromise();
      }
    }
    _makeFuncWrapper(id) {
      const go = this;
      return function() {
        const event = { id, this: this, args: arguments };
        go._pendingEvent = event;
        go._resume();
        return event.result;
      };
    }
  };
})();
class BrowserFileSystem {
  constructor() {
    __publicField(this, "mode", "virtual");
    __publicField(this, "directoryHandle", null);
    __publicField(this, "virtualPrefix", "layerfs:");
  }
  /**
   * Check if File System Access API is supported
   */
  isFileSystemAccessSupported() {
    return "showDirectoryPicker" in window;
  }
  /**
   * Get current storage mode
   */
  getMode() {
    return this.mode;
  }
  /**
   * Set storage mode
   */
  setMode(mode) {
    this.mode = mode;
    console.log(`[BrowserFS] Storage mode set to: ${mode}`);
  }
  /**
   * Request directory access from user
   * Shows native directory picker dialog
   */
  async requestDirectoryAccess() {
    if (!this.isFileSystemAccessSupported()) {
      console.warn("[BrowserFS] File System Access API not supported in this browser");
      return false;
    }
    try {
      this.directoryHandle = await window.showDirectoryPicker({
        mode: "readwrite"
      });
      this.mode = "real";
      console.log("[BrowserFS] Directory access granted");
      return true;
    } catch (err) {
      if (err.name !== "AbortError") {
        console.error("[BrowserFS] Error requesting directory access:", err);
      } else {
        console.log("[BrowserFS] User cancelled directory picker");
      }
      return false;
    }
  }
  /**
   * Read file contents
   */
  async readFile(path) {
    if (this.mode === "real" && this.directoryHandle) {
      try {
        const fileHandle = await this.getFileHandle(path);
        const file = await fileHandle.getFile();
        const content2 = await file.text();
        console.log(`[BrowserFS] Read file (real): ${path}`);
        return { type: "Some", value: content2 };
      } catch (err) {
        console.warn(`[BrowserFS] Real FS read failed for ${path}:`, err);
      }
    }
    const key = this.virtualPrefix + path;
    const content = localStorage.getItem(key);
    if (content !== null) {
      console.log(`[BrowserFS] Read file (virtual): ${path}`);
      return { type: "Some", value: content };
    }
    return { type: "None" };
  }
  /**
   * Write file contents
   */
  async writeFile(path, content) {
    if (this.mode === "real" && this.directoryHandle) {
      try {
        const fileHandle = await this.getFileHandle(path, { create: true });
        const writable = await fileHandle.createWritable();
        await writable.write(content);
        await writable.close();
        console.log(`[BrowserFS] Wrote file (real): ${path}`);
        return { type: "Some", value: content };
      } catch (err) {
        console.error(`[BrowserFS] Real FS write failed for ${path}:`, err);
        return { type: "None" };
      }
    }
    try {
      const key = this.virtualPrefix + path;
      localStorage.setItem(key, content);
      console.log(`[BrowserFS] Wrote file (virtual): ${path}`);
      return { type: "Some", value: content };
    } catch (err) {
      console.error(`[BrowserFS] localStorage write failed for ${path}:`, err);
      return { type: "None" };
    }
  }
  /**
   * Check if file exists
   */
  async exists(path) {
    if (this.mode === "real" && this.directoryHandle) {
      try {
        await this.getFileHandle(path);
        return true;
      } catch {
        return false;
      }
    }
    const key = this.virtualPrefix + path;
    return localStorage.getItem(key) !== null;
  }
  /**
   * Delete file
   */
  async deleteFile(path) {
    if (this.mode === "real" && this.directoryHandle) {
      try {
        const parts = path.split("/").filter((p) => p);
        const fileName = parts.pop();
        let currentDir = this.directoryHandle;
        for (const part of parts) {
          currentDir = await currentDir.getDirectoryHandle(part);
        }
        await currentDir.removeEntry(fileName);
        console.log(`[BrowserFS] Deleted file (real): ${path}`);
        return { type: "Some", value: path };
      } catch (err) {
        console.warn(`[BrowserFS] Real FS delete failed for ${path}:`, err);
        return { type: "None" };
      }
    }
    const key = this.virtualPrefix + path;
    if (localStorage.getItem(key) !== null) {
      localStorage.removeItem(key);
      console.log(`[BrowserFS] Deleted file (virtual): ${path}`);
      return { type: "Some", value: path };
    }
    return { type: "None" };
  }
  /**
   * List files in directory
   */
  async listFiles(directory) {
    if (this.mode === "real" && this.directoryHandle) {
      try {
        const dirHandle = await this.getDirectoryHandle(directory);
        const files2 = [];
        const entries = dirHandle.values();
        for await (const entry of entries) {
          files2.push(entry.name);
        }
        console.log(`[BrowserFS] Listed directory (real): ${directory} - ${files2.length} entries`);
        return { type: "Some", value: files2 };
      } catch (err) {
        console.warn(`[BrowserFS] Real FS list failed for ${directory}:`, err);
        return { type: "None" };
      }
    }
    const prefix = this.virtualPrefix + (directory ? directory + "/" : "");
    const files = /* @__PURE__ */ new Set();
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key?.startsWith(prefix)) {
        const relativePath = key.substring(prefix.length);
        const fileName = relativePath.split("/")[0];
        if (fileName) {
          files.add(fileName);
        }
      }
    }
    const fileList = Array.from(files);
    console.log(`[BrowserFS] Listed directory (virtual): ${directory} - ${fileList.length} entries`);
    return fileList.length > 0 ? { type: "Some", value: fileList } : { type: "None" };
  }
  /**
   * Helper: Get file handle from path
   */
  async getFileHandle(path, options) {
    if (!this.directoryHandle) {
      throw new Error("No directory access");
    }
    const parts = path.split("/").filter((p) => p);
    let currentDir = this.directoryHandle;
    for (let i = 0; i < parts.length - 1; i++) {
      currentDir = await currentDir.getDirectoryHandle(parts[i], { create: true });
    }
    const fileName = parts[parts.length - 1];
    return await currentDir.getFileHandle(fileName, options);
  }
  /**
   * Helper: Get directory handle from path
   */
  async getDirectoryHandle(path) {
    if (!this.directoryHandle) {
      throw new Error("No directory access");
    }
    if (!path || path === "." || path === "/") {
      return this.directoryHandle;
    }
    const parts = path.split("/").filter((p) => p);
    let currentDir = this.directoryHandle;
    for (const part of parts) {
      currentDir = await currentDir.getDirectoryHandle(part);
    }
    return currentDir;
  }
}
const browserFS = new BrowserFileSystem();
window.layerFileSystem = {
  // Storage mode control
  isSupported: () => browserFS.isFileSystemAccessSupported(),
  getMode: () => browserFS.getMode(),
  setMode: (mode) => browserFS.setMode(mode),
  requestAccess: () => browserFS.requestDirectoryAccess(),
  // File operations (all return promises that WASM will await)
  readFile: (path) => browserFS.readFile(path),
  writeFile: (path, content) => browserFS.writeFile(path, content),
  exists: (path) => browserFS.exists(path),
  deleteFile: (path) => browserFS.deleteFile(path),
  listFiles: (dir) => browserFS.listFiles(dir),
  // Synchronous versions for virtual mode only (for WASM deadlock fix)
  readFileSync: (path) => {
    const key = browserFS["virtualPrefix"] + path;
    const content = localStorage.getItem(key);
    return content !== null ? { type: "Some", value: content } : { type: "None" };
  },
  writeFileSync: (path, content) => {
    try {
      const key = browserFS["virtualPrefix"] + path;
      localStorage.setItem(key, content);
      console.log(`[BrowserFS] Wrote file (virtual): ${path}`);
      return { type: "Some", value: content };
    } catch (err) {
      console.error(`[BrowserFS] localStorage write failed for ${path}:`, err);
      return { type: "None" };
    }
  },
  existsSync: (path) => {
    const key = browserFS["virtualPrefix"] + path;
    return localStorage.getItem(key) !== null;
  },
  deleteFileSync: (path) => {
    const key = browserFS["virtualPrefix"] + path;
    const existed = localStorage.getItem(key) !== null;
    if (existed) {
      localStorage.removeItem(key);
      console.log(`[BrowserFS] Deleted file (virtual): ${path}`);
      return { type: "Some", value: path };
    }
    return { type: "None" };
  },
  listFilesSync: (dir) => {
    const prefix = browserFS["virtualPrefix"] + (dir ? dir + "/" : "");
    const files = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.startsWith(prefix)) {
        const relativePath = key.substring(browserFS["virtualPrefix"].length);
        files.push(relativePath);
      }
    }
    return { type: "Some", value: files };
  }
};
console.log("[BrowserFS] Initialized with mode:", browserFS.getMode());
console.log("[BrowserFS] File System Access API supported:", browserFS.isFileSystemAccessSupported());
async function startInterpreter(wasm) {
  const go = new window.Go();
  const { instance } = await WebAssembly.instantiate(wasm, go.importObject);
  void go.run(instance);
}
function internalError(message) {
  return { success: false, errors: [{ kind: "internal", line: 0, column: 0, message }] };
}
function callInterpreter(fn, ...args) {
  const exported = window[fn];
  if (!exported) {
    return internalError(`${fn} is not available — the interpreter may have crashed; reload the page`);
  }
  try {
    return JSON.parse(exported(...args));
  } catch (error) {
    return internalError(`${fn} failed: ${error instanceof Error ? error.message : error}`);
  }
}
function completeRun(result) {
  return { success: false, errors: [], result: "", kind: "none", logs: [], ...result };
}
const hsl = (c) => `hsl(${c.hue} ${c.sat}% ${c.light}%)`;
function drawScene(canvas, scene) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const unit = canvas.width / scene.width;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.shadowBlur = 0;
  ctx.fillStyle = hsl(scene.background);
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineCap = "round";
  for (const s of scene.shapes) {
    const alpha = Math.min(1, Math.max(0, s.alpha));
    if (alpha === 0 || s.scale === 0) continue;
    const color = hsl(s);
    const k = unit * s.scale;
    const cos = Math.cos(s.rotate) * k;
    const sin = Math.sin(s.rotate) * k;
    ctx.setTransform(cos, sin, -sin, cos, canvas.width / 2 + s.x * unit, canvas.height / 2 + s.y * unit);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    ctx.shadowColor = color;
    ctx.shadowBlur = Math.max(0, s.glow) * Math.abs(k);
    switch (s.shape) {
      case "circle":
        ctx.beginPath();
        ctx.arc(0, 0, Math.max(0, s.size), 0, Math.PI * 2);
        ctx.fill();
        break;
      case "rect":
        ctx.fillRect(-s.width / 2, -s.height / 2, s.width, s.height);
        break;
      case "line":
        ctx.strokeStyle = color;
        ctx.lineWidth = Math.max(0.01, s.thickness);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(s.dx, s.dy);
        ctx.stroke();
        break;
      case "label":
        ctx.font = `600 ${Math.max(0, s.size)}px "Fira Code", "SFMono-Regular", Menlo, monospace`;
        ctx.fillText(s.text, 0, 0);
        break;
    }
  }
}
function fitCanvas(canvas, scene, boxWidth, boxHeight) {
  const k = Math.min(boxWidth / scene.width, boxHeight / scene.height);
  const width = Math.max(1, Math.floor(scene.width * k));
  const height = Math.max(1, Math.floor(scene.height * k));
  const density = window.devicePixelRatio || 1;
  const w = Math.round(width * density);
  const h = Math.round(height * density);
  if (canvas.width === w && canvas.height === h) return;
  canvas.width = w;
  canvas.height = h;
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;
}
const LONGEST_GAP_S = 1;
const inMilliseconds = (seconds) => Math.round(seconds * 1e3) / 1e3;
class Picture {
  /**
   * `onProblem` is told when frames start to fail, and when they work again (no
   * issues). With a `clock`, the time is what it says, in seconds.
   */
  constructor(box, draw, onProblem, clock) {
    __publicField(this, "playing", true);
    __publicField(this, "t", 0);
    __publicField(this, "last", 0);
    __publicField(this, "raf", 0);
    __publicField(this, "scene", null);
    __publicField(this, "problem", "");
    __publicField(this, "canvas", document.createElement("canvas"));
    __publicField(this, "observer", new ResizeObserver(() => this.paint()));
    __publicField(this, "frame", (now) => {
      this.raf = requestAnimationFrame(this.frame);
      const elapsed = (now - this.last) / 1e3;
      this.last = now;
      if (!this.playing) return;
      if (this.clock) this.t = inMilliseconds(this.clock());
      else if (elapsed < LONGEST_GAP_S) this.t = inMilliseconds((this.t + elapsed) % (this.scene?.duration ?? Infinity));
      this.report(this.show(this.draw));
    });
    this.box = box;
    this.draw = draw;
    this.onProblem = onProblem;
    this.clock = clock;
    if (clock) this.t = inMilliseconds(clock());
    this.canvas.setAttribute("role", "img");
    box.append(this.canvas);
    this.observer.observe(box);
    this.report(this.show(draw));
    this.raf = requestAnimationFrame(this.frame);
  }
  /** Go on with another program, if it draws a picture now. Returns why it doesn't. */
  use(draw) {
    const issues = this.show(draw);
    if (issues.length === 0) {
      this.draw = draw;
      this.report([]);
    }
    return issues;
  }
  stop() {
    cancelAnimationFrame(this.raf);
    this.observer.disconnect();
    this.canvas.remove();
  }
  show(draw) {
    const res = draw(this.t);
    if (!res.success) return res.errors;
    if (!res.scene) return [{ kind: "runtime", line: 0, column: 0, message: "the program does not return a picture" }];
    this.scene = res.scene;
    this.paint();
    return [];
  }
  report(issues) {
    const problem = JSON.stringify(issues);
    if (problem === (this.problem || "[]")) return;
    this.problem = problem;
    this.onProblem(issues);
  }
  paint() {
    if (!this.scene) return;
    fitCanvas(this.canvas, this.scene, this.box.clientWidth, this.box.clientHeight);
    drawScene(this.canvas, this.scene);
    this.canvas.setAttribute("aria-label", `Picture of ${this.scene.shapes.length} shapes`);
  }
}
const BLEND_MODES = [
  { value: "override", label: "Override", help: "Top layer wins; call lower layers explicitly (core.f)" },
  { value: "chain", label: "Chain", help: "Bottom layer runs first; each higher layer receives the previous result" },
  { value: "collect", label: "Collect", help: "Every layer runs; results are returned as a list (top first)" },
  { value: "fallback", label: "Fallback", help: "Try layers top-down; first result that is not None wins" }
];
const BUILTIN_LAYERS = ["core", "ui", "debug", "data"];
function isBuiltinLayer(name) {
  return BUILTIN_LAYERS.includes(name);
}
const LAYER_COLORS = {
  core: "#4caf50",
  ui: "#2196f3",
  debug: "#ff9800",
  data: "#9c27b0"
};
const CUSTOM_COLORS = ["#f44336", "#009688", "#e91e63", "#3f51b5", "#795548", "#00bcd4", "#afb42b", "#607d8b"];
function colorFor(name, index = 0) {
  return LAYER_COLORS[name] ?? CUSTOM_COLORS[index % CUSTOM_COLORS.length];
}
function normalizeOrder(layers) {
  const core = layers.filter((l) => l.name === "core");
  return [...layers.filter((l) => l.name !== "core"), ...core];
}
function definedFunctions(code) {
  const names = /* @__PURE__ */ new Set();
  for (const m of code.matchAll(/\bfn\s+(\w+)\s*\(/g)) names.add(m[1]);
  return names;
}
const isBlendMode = (m) => BLEND_MODES.some((b) => b.value === m);
function blendClause(blend, included) {
  const defined = new Set(included.flatMap((l) => [...definedFunctions(l.code)]));
  const entries = Object.entries(blend.perFunction).filter(([name]) => defined.has(name));
  if (entries.length === 0) return blend.mode === "override" ? "" : ` blend: ${blend.mode}`;
  const parts = [...blend.mode !== "override" ? [`_: ${blend.mode}`] : [], ...entries.map(([name, mode]) => `${name}: ${mode}`)];
  return ` blend: {${parts.join(", ")}}`;
}
function conditionNames(layers) {
  const names = /* @__PURE__ */ new Set();
  for (const l of layers) {
    if (!l.enabled || !l.condition || l.name === "core") continue;
    const code = l.condition.replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'/g, "");
    for (const m of code.matchAll(/[A-Za-z_]\w*/g)) names.add(m[0]);
  }
  return names;
}
function layerEntry(layer) {
  const condition = layer.name !== "core" ? layer.condition?.replace(/\s*\n\s*/g, " ").trim() : "";
  return condition ? `${layer.name} if ${condition}` : layer.name;
}
function buildProgram(layers, mainCode, blend, opts = {}) {
  const indent = opts.indent ?? 0;
  const pad = " ".repeat(indent);
  const lines = [...opts.header ?? []];
  const segments = [];
  const bottomUp = [...layers].reverse();
  const enabled = bottomUp.filter((l) => l.enabled);
  const included = opts.includeDisabled ? bottomUp : enabled;
  lines.push(`@layers [${enabled.map(layerEntry).join(", ")}]${blendClause(blend, included)}`, "");
  for (const layer of included) {
    const annotation = !isBuiltinLayer(layer.name) && layer.impure ? "<impure>" : "";
    lines.push(`@layer${annotation} ${layer.name} {`);
    const code2 = layer.code.split("\n");
    segments.push({ target: layer.id, firstLine: lines.length + 1, lineCount: code2.length, indent });
    lines.push(...code2.map((line) => line ? pad + line : line));
    lines.push("}", "");
  }
  const main = mainCode.split("\n");
  segments.push({ target: "main", firstLine: lines.length + 1, lineCount: main.length, indent: 0 });
  lines.push(...main);
  const code = [...included.map((l) => l.code), mainCode].join("\n").replace(/#.*$/gm, "");
  return { source: lines.join("\n"), segments, usesScene: /\bscene\s*\(/.test(code) };
}
function locateIssue(issue, program) {
  for (const seg of program.segments) {
    if (issue.line >= seg.firstLine && issue.line < seg.firstLine + seg.lineCount) {
      return {
        ...issue,
        target: seg.target,
        targetLine: issue.line - seg.firstLine + 1,
        targetColumn: Math.max(1, issue.column - seg.indent)
      };
    }
  }
  return { ...issue, target: null, targetLine: issue.line, targetColumn: issue.column };
}
function describeLocation(issue, layers) {
  if (issue.target === null) return issue.line > 0 ? `line ${issue.line}` : "";
  const name = issue.target === "main" ? "main" : layers.find((l) => l.id === issue.target)?.name ?? "?";
  return `${name}:${issue.targetLine}:${issue.targetColumn}`;
}
const SAVED_BY = "# Layer program — saved by the Layer Visual Editor";
function projectFromSplit(split) {
  const enabled = split.enabledLayers ?? [];
  const declared = split.declaredLayers ?? [];
  const code = split.layers ?? {};
  const purity = split.purity ?? {};
  const conditions = split.conditions ?? {};
  const ordered = [];
  const add = (name) => {
    if (!ordered.includes(name)) ordered.push(name);
  };
  [...enabled].reverse().forEach(add);
  [...declared].reverse().forEach(add);
  ["debug", "ui", "data", "core"].forEach(add);
  let customIndex = 0;
  const layers = ordered.map((name) => ({
    id: isBuiltinLayer(name) ? name : `custom_${name}`,
    name,
    enabled: name === "core" || enabled.includes(name),
    color: colorFor(name, isBuiltinLayer(name) ? 0 : customIndex++),
    locked: name === "core",
    code: code[name] ?? `# ${name} layer
`,
    impure: purity[name] === "impure" ? true : void 0,
    condition: name !== "core" ? conditions[name] : void 0
  }));
  const perFunction = {};
  for (const [name, mode] of Object.entries(split.blendModes ?? {})) if (isBlendMode(mode)) perFunction[name] = mode;
  const blend = { mode: isBlendMode(split.blendMode) ? split.blendMode : "override", perFunction };
  return { layers: normalizeOrder(layers), mainCode: split.mainExpression ?? "", blend, header: !split.header || split.header === SAVED_BY ? "" : split.header };
}
async function gunzip(bytes) {
  if (!("DecompressionStream" in window)) throw new Error("this page needs a more recent browser");
  return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
}
function readProgram(source) {
  const split = callInterpreter("parseLayerFile", source);
  if (!split.success) throw new Error(split.errors?.map((e) => e.message).join("\n") || "the program could not be read");
  return projectFromSplit(split);
}
const describe = (issues, program, layers) => issues.map((issue) => [describeLocation(locateIssue(issue, program), layers), issue.message].filter(Boolean).join("  ")).join("\n");
function prepare(project, layers, vars, given = {}) {
  const program = buildProgram(layers, project.mainCode, project.blend);
  const names = conditionNames(layers);
  const set = { ...Object.fromEntries(Object.entries(vars).filter(([v]) => names.has(v))), ...given };
  const run = (options = {}) => {
    const { t = 0, ...app } = options;
    return completeRun(callInterpreter("executeLayer", program.source, JSON.stringify({ ...app, vars: program.usesScene ? { ...set, t } : set })));
  };
  return { program, run, describe: (issues) => describe(issues, program, layers) };
}
function withData(project, data) {
  const takes = (name) => /^[A-Za-z_]\w*$/.test(name) && project.layers.some((l) => new RegExp(`\\bfn\\s+${name}\\s*\\(\\s*\\)`).test(l.code));
  const names = Object.keys(data).filter((name) => data[name] !== void 0 && takes(name));
  if (names.length === 0) return { project, given: {} };
  let layerName = "given";
  while (project.layers.some((l) => l.name === layerName)) layerName += "_";
  const layer = {
    id: layerName,
    name: layerName,
    enabled: true,
    color: "#607d8b",
    locked: true,
    code: names.map((name) => `fn ${name}() = given_${name}`).join("\n")
  };
  const perFunction = { ...project.blend.perFunction, ...Object.fromEntries(names.map((name) => [name, "override"])) };
  return {
    project: { ...project, layers: [layer, ...project.layers], blend: { ...project.blend, perFunction } },
    given: Object.fromEntries(names.map((name) => [`given_${name}`, data[name]]))
  };
}
let started;
function startLayer(interpreter) {
  started ?? (started = (async () => {
    const bytes = new Uint8Array(interpreter);
    const packed = bytes[0] === 31 && bytes[1] === 139;
    await startInterpreter(packed ? await gunzip(bytes) : interpreter);
  })().catch((error) => {
    started = void 0;
    throw error;
  }));
  return started;
}
function playPicture(box, source, options = {}) {
  const project = readProgram(source);
  const prepareWith = (data) => {
    const filled = withData(project, data);
    return prepare(filled.project, filled.project.layers, {}, filled.given);
  };
  let current = prepareWith(options.data ?? {});
  const frame = document.createElement("div");
  frame.style.cssText = "position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; overflow: hidden;";
  box.append(frame);
  const picture = new Picture(frame, (t) => current.run({ t }), (issues) => options.onProblem?.(current.describe(issues)), options.time);
  return {
    update(data) {
      current = prepareWith(data);
    },
    stop() {
      picture.stop();
      frame.remove();
    }
  };
}
export {
  playPicture,
  startLayer
};
