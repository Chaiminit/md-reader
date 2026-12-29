const { resolve } = require('path')
const os = require('os')
const fs = require('fs')
const webpack = require('webpack')
const { CleanWebpackPlugin } = require('clean-webpack-plugin')
const MiniCssExtractPlugin = require('mini-css-extract-plugin')
const CopyWebpackPlugin = require('copy-webpack-plugin')
const FriendlyErrors = require('@nuxt/friendly-errors-webpack-plugin')
const SveltePreprocess = require('svelte-preprocess')

function readLocalKey() {
  if (process.env.MD_READER_AI_KEY) return process.env.MD_READER_AI_KEY.trim()
  try {
    return fs.readFileSync(resolve(os.homedir(), '.config/md-reader/hub-key'), 'utf8').trim()
  } catch (_) {
    return ''
  }
}

module.exports = {
  entry: {
    content: resolve(__dirname, '../src/main.ts'),
    'ai-content': resolve(__dirname, '../src/ai/ai-content.ts'),
    background: resolve(__dirname, '../src/background.ts'),
    popup: resolve(__dirname, '../src/popup/index.ts'),
  },
  output: {
    filename: 'js/[name].js',
    path: resolve(__dirname, '../extension'),
    publicPath: './',
  },
  module: {
    rules: [
      {
        test: /\.(js|ts)$/,
        use: {
          loader: 'esbuild-loader',
          options: { loader: 'ts', target: 'esnext' },
        },
        exclude: /node_modules/,
      },
      {
        test: /\.svelte$/,
        use: {
          loader: 'svelte-loader',
          options: {
            preprocess: SveltePreprocess.typescript(),
          },
        },
      },
      {
        test: /\.(css|less)$/,
        use: [
          MiniCssExtractPlugin.loader,
          {
            loader: 'css-loader',
            options: {
              esModule: false,
            },
          },
          'less-loader',
        ],
      },
      {
        test: /\.svg$/,
        use: 'svg-loader',
        exclude: /node_modules/,
      },
      {
        test: /\.woff2$/,
        type: 'asset/resource',
        generator: {
          outputPath: 'fonts',
          publicPath: 'chrome-extension://__MSG_@@extension_id__/fonts/',
        },
      },
    ],
  },
  resolve: {
    extensions: ['.ts', '.js', '.svelte', '.json', '.less'],
    alias: {
      '@': resolve(__dirname, '../src'),
    },
  },
  stats: 'errors-only',
  plugins: [
    new webpack.DefinePlugin({
      // 仅在构建机器本地读取 hub-key 注入产物；该文件不入 git，dist/extension 也已 gitignore
      __MD_READER_AI_KEY__: JSON.stringify(readLocalKey()),
      __MD_READER_AI_BASE__: JSON.stringify('http://10.126.126.1:3100/v1'),
      __MD_READER_AI_FALLBACK_BASE__: JSON.stringify('https://api.chaim.ink/v1'),
    }),
    new FriendlyErrors(),
    new CleanWebpackPlugin(),
    new MiniCssExtractPlugin({
      filename: 'css/[name].css',
    }),
    new CopyWebpackPlugin({
      patterns: [
        {
          from: resolve(__dirname, '../src/manifest.json'),
        },
        {
          from: resolve(__dirname, '../src/_locales'),
          to: '_locales',
        },
        {
          from: resolve(__dirname, '../src/images'),
          to: 'images',
        },
        {
          from: resolve(__dirname, '../src/popup/index.html'),
          to: 'popup.html',
        },
      ],
    }),
  ],
}
