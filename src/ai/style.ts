export default `
:host {
  all: initial;
}
* {
  box-sizing: border-box;
}
.card {
  width: 100%;
  background: #f6f1e6;
  color: #33312d;
  border: 1px solid #d8ceba;
  border-radius: 10px;
  box-shadow: 0 8px 26px rgba(40, 34, 20, 0.16);
  font-family: 'Noto Sans', 'Liberation Sans', 'Noto Sans CJK SC', 'PingFang SC', 'Microsoft YaHei', sans-serif;
  font-size: 15px;
  line-height: 1.65;
  color-scheme: light;
  overflow: hidden;
  cursor: default;
  display: flex;
  flex-direction: column;
  max-height: min(72vh, 640px);
}
.header {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 9px 12px;
  border-bottom: 1px solid #e4dccb;
  background: #efe9dc;
}
.title {
  font-size: 13px;
  font-weight: 600;
  color: #4a67b8;
  white-space: nowrap;
  margin-right: auto;
}
.model {
  flex: 0 0 auto;
  width: 122px;
  font-size: 12px;
  padding: 3px 6px;
  border: 1px solid #d8ceba;
  border-radius: 5px;
  background: #fbf8f1;
  color: #33312d;
  font-family: inherit;
  outline: none;
  cursor: pointer;
}
.close {
  border: none;
  background: transparent;
  color: #7a7264;
  font-size: 19px;
  line-height: 1;
  padding: 2px 6px;
  cursor: pointer;
  border-radius: 4px;
}
.close:hover {
  background: #e5decd;
  color: #33312d;
}
.quote {
  margin: 9px 12px 0;
  padding: 6px 9px;
  background: #f2ece0;
  border-left: 3px solid #b5a88d;
  border-radius: 4px;
  font-size: 12.5px;
  line-height: 1.5;
  color: #4f4739;
  max-height: 66px;
  overflow-y: auto;
  white-space: pre-wrap;
  overflow-wrap: break-word;
  user-select: text;
}
.body {
  padding: 10px 14px;
  overflow-y: auto;
  flex: 1;
  min-height: 44px;
  user-select: text;
}
.q-label {
  margin-top: 8px;
  padding-top: 8px;
  border-top: 1px dashed #ded5c3;
  font-size: 12.5px;
  color: #6f6758;
  font-weight: 600;
}
.a-text {
  font-size: 15px;
  line-height: 1.75;
  color: #2f2c27;
  white-space: pre-wrap;
  overflow-wrap: break-word;
}
.status {
  font-size: 13px;
  color: #7d7465;
  padding: 4px 0;
}
.status.error {
  color: #b44336;
  white-space: pre-wrap;
}
.a-text code {
  font-family: 'JetBrains Mono', 'Liberation Mono', 'DejaVu Sans Mono', monospace;
  font-size: 0.88em;
  background: #ebe4d4;
  padding: 1px 4px;
  border-radius: 4px;
}
.input-row {
  display: flex;
  gap: 7px;
  padding: 9px 12px;
  border-top: 1px solid #e4dccb;
  background: #f2ece0;
}
.input {
  flex: 1;
  min-width: 0;
  font-size: 14px;
  font-family: inherit;
  padding: 7px 10px;
  border: 1px solid #d6ccb6;
  border-radius: 6px;
  background: #fffdf8;
  color: #33312d;
  outline: none;
}
.input:focus {
  border-color: #4a67b8;
}
.send {
  font-size: 13px;
  font-family: inherit;
  border: none;
  border-radius: 6px;
  padding: 7px 12px;
  background: #4a67b8;
  color: #fff;
  cursor: pointer;
  white-space: nowrap;
}
.send:disabled {
  background: #a8b4d4;
  cursor: default;
}
`
