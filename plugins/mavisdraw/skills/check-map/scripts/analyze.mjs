#!/usr/bin/env node
// MavisDraw check-map: prints the architecture of the checkout it runs in.
// Generated from packages/compat/src/repo/skillCli.ts; do not edit by hand
// (pnpm --filter @mavisdraw/compat run build:skill).
import { createRequire as __createRequire } from 'node:module';
const require = __createRequire(import.meta.url);
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __require = /* @__PURE__ */ ((x) => typeof require !== "undefined" ? require : typeof Proxy !== "undefined" ? new Proxy(x, {
  get: (a, b) => (typeof require !== "undefined" ? require : a)[b]
}) : x)(function(x) {
  if (typeof require !== "undefined") return require.apply(this, arguments);
  throw Error('Dynamic require of "' + x + '" is not supported');
});
var __commonJS = (cb, mod) => function __require2() {
  return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/nodes/identity.js
var require_identity = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/nodes/identity.js"(exports) {
    "use strict";
    var ALIAS = /* @__PURE__ */ Symbol.for("yaml.alias");
    var DOC = /* @__PURE__ */ Symbol.for("yaml.document");
    var MAP = /* @__PURE__ */ Symbol.for("yaml.map");
    var PAIR = /* @__PURE__ */ Symbol.for("yaml.pair");
    var SCALAR = /* @__PURE__ */ Symbol.for("yaml.scalar");
    var SEQ = /* @__PURE__ */ Symbol.for("yaml.seq");
    var NODE_TYPE = /* @__PURE__ */ Symbol.for("yaml.node.type");
    var isAlias = (node) => !!node && typeof node === "object" && node[NODE_TYPE] === ALIAS;
    var isDocument = (node) => !!node && typeof node === "object" && node[NODE_TYPE] === DOC;
    var isMap2 = (node) => !!node && typeof node === "object" && node[NODE_TYPE] === MAP;
    var isPair = (node) => !!node && typeof node === "object" && node[NODE_TYPE] === PAIR;
    var isScalar = (node) => !!node && typeof node === "object" && node[NODE_TYPE] === SCALAR;
    var isSeq2 = (node) => !!node && typeof node === "object" && node[NODE_TYPE] === SEQ;
    function isCollection(node) {
      if (node && typeof node === "object")
        switch (node[NODE_TYPE]) {
          case MAP:
          case SEQ:
            return true;
        }
      return false;
    }
    function isNode(node) {
      if (node && typeof node === "object")
        switch (node[NODE_TYPE]) {
          case ALIAS:
          case MAP:
          case SCALAR:
          case SEQ:
            return true;
        }
      return false;
    }
    var hasAnchor = (node) => (isScalar(node) || isCollection(node)) && !!node.anchor;
    exports.ALIAS = ALIAS;
    exports.DOC = DOC;
    exports.MAP = MAP;
    exports.NODE_TYPE = NODE_TYPE;
    exports.PAIR = PAIR;
    exports.SCALAR = SCALAR;
    exports.SEQ = SEQ;
    exports.hasAnchor = hasAnchor;
    exports.isAlias = isAlias;
    exports.isCollection = isCollection;
    exports.isDocument = isDocument;
    exports.isMap = isMap2;
    exports.isNode = isNode;
    exports.isPair = isPair;
    exports.isScalar = isScalar;
    exports.isSeq = isSeq2;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/visit.js
var require_visit = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/visit.js"(exports) {
    "use strict";
    var identity = require_identity();
    var BREAK2 = /* @__PURE__ */ Symbol("break visit");
    var SKIP = /* @__PURE__ */ Symbol("skip children");
    var REMOVE = /* @__PURE__ */ Symbol("remove node");
    function visit(node, visitor) {
      const visitor_ = initVisitor(visitor);
      if (identity.isDocument(node)) {
        const cd = visit_(null, node.contents, visitor_, Object.freeze([node]));
        if (cd === REMOVE)
          node.contents = null;
      } else
        visit_(null, node, visitor_, Object.freeze([]));
    }
    visit.BREAK = BREAK2;
    visit.SKIP = SKIP;
    visit.REMOVE = REMOVE;
    function visit_(key, node, visitor, path) {
      const ctrl = callVisitor(key, node, visitor, path);
      if (identity.isNode(ctrl) || identity.isPair(ctrl)) {
        replaceNode(key, path, ctrl);
        return visit_(key, ctrl, visitor, path);
      }
      if (typeof ctrl !== "symbol") {
        if (identity.isCollection(node)) {
          path = Object.freeze(path.concat(node));
          for (let i = 0; i < node.items.length; ++i) {
            const ci = visit_(i, node.items[i], visitor, path);
            if (typeof ci === "number")
              i = ci - 1;
            else if (ci === BREAK2)
              return BREAK2;
            else if (ci === REMOVE) {
              node.items.splice(i, 1);
              i -= 1;
            }
          }
        } else if (identity.isPair(node)) {
          path = Object.freeze(path.concat(node));
          const ck = visit_("key", node.key, visitor, path);
          if (ck === BREAK2)
            return BREAK2;
          else if (ck === REMOVE)
            node.key = null;
          const cv = visit_("value", node.value, visitor, path);
          if (cv === BREAK2)
            return BREAK2;
          else if (cv === REMOVE)
            node.value = null;
        }
      }
      return ctrl;
    }
    async function visitAsync(node, visitor) {
      const visitor_ = initVisitor(visitor);
      if (identity.isDocument(node)) {
        const cd = await visitAsync_(null, node.contents, visitor_, Object.freeze([node]));
        if (cd === REMOVE)
          node.contents = null;
      } else
        await visitAsync_(null, node, visitor_, Object.freeze([]));
    }
    visitAsync.BREAK = BREAK2;
    visitAsync.SKIP = SKIP;
    visitAsync.REMOVE = REMOVE;
    async function visitAsync_(key, node, visitor, path) {
      const ctrl = await callVisitor(key, node, visitor, path);
      if (identity.isNode(ctrl) || identity.isPair(ctrl)) {
        replaceNode(key, path, ctrl);
        return visitAsync_(key, ctrl, visitor, path);
      }
      if (typeof ctrl !== "symbol") {
        if (identity.isCollection(node)) {
          path = Object.freeze(path.concat(node));
          for (let i = 0; i < node.items.length; ++i) {
            const ci = await visitAsync_(i, node.items[i], visitor, path);
            if (typeof ci === "number")
              i = ci - 1;
            else if (ci === BREAK2)
              return BREAK2;
            else if (ci === REMOVE) {
              node.items.splice(i, 1);
              i -= 1;
            }
          }
        } else if (identity.isPair(node)) {
          path = Object.freeze(path.concat(node));
          const ck = await visitAsync_("key", node.key, visitor, path);
          if (ck === BREAK2)
            return BREAK2;
          else if (ck === REMOVE)
            node.key = null;
          const cv = await visitAsync_("value", node.value, visitor, path);
          if (cv === BREAK2)
            return BREAK2;
          else if (cv === REMOVE)
            node.value = null;
        }
      }
      return ctrl;
    }
    function initVisitor(visitor) {
      if (typeof visitor === "object" && (visitor.Collection || visitor.Node || visitor.Value)) {
        return Object.assign({
          Alias: visitor.Node,
          Map: visitor.Node,
          Scalar: visitor.Node,
          Seq: visitor.Node
        }, visitor.Value && {
          Map: visitor.Value,
          Scalar: visitor.Value,
          Seq: visitor.Value
        }, visitor.Collection && {
          Map: visitor.Collection,
          Seq: visitor.Collection
        }, visitor);
      }
      return visitor;
    }
    function callVisitor(key, node, visitor, path) {
      if (typeof visitor === "function")
        return visitor(key, node, path);
      if (identity.isMap(node))
        return visitor.Map?.(key, node, path);
      if (identity.isSeq(node))
        return visitor.Seq?.(key, node, path);
      if (identity.isPair(node))
        return visitor.Pair?.(key, node, path);
      if (identity.isScalar(node))
        return visitor.Scalar?.(key, node, path);
      if (identity.isAlias(node))
        return visitor.Alias?.(key, node, path);
      return void 0;
    }
    function replaceNode(key, path, node) {
      const parent = path[path.length - 1];
      if (identity.isCollection(parent)) {
        parent.items[key] = node;
      } else if (identity.isPair(parent)) {
        if (key === "key")
          parent.key = node;
        else
          parent.value = node;
      } else if (identity.isDocument(parent)) {
        parent.contents = node;
      } else {
        const pt = identity.isAlias(parent) ? "alias" : "scalar";
        throw new Error(`Cannot replace node with ${pt} parent`);
      }
    }
    exports.visit = visit;
    exports.visitAsync = visitAsync;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/doc/directives.js
var require_directives = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/doc/directives.js"(exports) {
    "use strict";
    var identity = require_identity();
    var visit = require_visit();
    var escapeChars = {
      "!": "%21",
      ",": "%2C",
      "[": "%5B",
      "]": "%5D",
      "{": "%7B",
      "}": "%7D"
    };
    var escapeTagName = (tn) => tn.replace(/[!,[\]{}]/g, (ch) => escapeChars[ch]);
    var Directives = class _Directives {
      constructor(yaml, tags) {
        this.docStart = null;
        this.docEnd = false;
        this.yaml = Object.assign({}, _Directives.defaultYaml, yaml);
        this.tags = Object.assign({}, _Directives.defaultTags, tags);
      }
      clone() {
        const copy2 = new _Directives(this.yaml, this.tags);
        copy2.docStart = this.docStart;
        return copy2;
      }
      /**
       * During parsing, get a Directives instance for the current document and
       * update the stream state according to the current version's spec.
       */
      atDocument() {
        const res = new _Directives(this.yaml, this.tags);
        switch (this.yaml.version) {
          case "1.1":
            this.atNextDocument = true;
            break;
          case "1.2":
            this.atNextDocument = false;
            this.yaml = {
              explicit: _Directives.defaultYaml.explicit,
              version: "1.2"
            };
            this.tags = Object.assign({}, _Directives.defaultTags);
            break;
        }
        return res;
      }
      /**
       * @param onError - May be called even if the action was successful
       * @returns `true` on success
       */
      add(line, onError) {
        if (this.atNextDocument) {
          this.yaml = { explicit: _Directives.defaultYaml.explicit, version: "1.1" };
          this.tags = Object.assign({}, _Directives.defaultTags);
          this.atNextDocument = false;
        }
        const parts = line.trim().split(/[ \t]+/);
        const name = parts.shift();
        switch (name) {
          case "%TAG": {
            if (parts.length !== 2) {
              onError(0, "%TAG directive should contain exactly two parts");
              if (parts.length < 2)
                return false;
            }
            const [handle, prefix] = parts;
            this.tags[handle] = prefix;
            return true;
          }
          case "%YAML": {
            this.yaml.explicit = true;
            if (parts.length !== 1) {
              onError(0, "%YAML directive should contain exactly one part");
              return false;
            }
            const [version] = parts;
            if (version === "1.1" || version === "1.2") {
              this.yaml.version = version;
              return true;
            } else {
              const isValid = /^\d+\.\d+$/.test(version);
              onError(6, `Unsupported YAML version ${version}`, isValid);
              return false;
            }
          }
          default:
            onError(0, `Unknown directive ${name}`, true);
            return false;
        }
      }
      /**
       * Resolves a tag, matching handles to those defined in %TAG directives.
       *
       * @returns Resolved tag, which may also be the non-specific tag `'!'` or a
       *   `'!local'` tag, or `null` if unresolvable.
       */
      tagName(source, onError) {
        if (source === "!")
          return "!";
        if (source[0] !== "!") {
          onError(`Not a valid tag: ${source}`);
          return null;
        }
        if (source[1] === "<") {
          const verbatim = source.slice(2, -1);
          if (verbatim === "!" || verbatim === "!!") {
            onError(`Verbatim tags aren't resolved, so ${source} is invalid.`);
            return null;
          }
          if (source[source.length - 1] !== ">")
            onError("Verbatim tags must end with a >");
          return verbatim;
        }
        const [, handle, suffix] = source.match(/^(.*!)([^!]*)$/s);
        if (!suffix)
          onError(`The ${source} tag has no suffix`);
        const prefix = this.tags[handle];
        if (prefix) {
          try {
            return prefix + decodeURIComponent(suffix);
          } catch (error) {
            onError(String(error));
            return null;
          }
        }
        if (handle === "!")
          return source;
        onError(`Could not resolve tag: ${source}`);
        return null;
      }
      /**
       * Given a fully resolved tag, returns its printable string form,
       * taking into account current tag prefixes and defaults.
       */
      tagString(tag) {
        for (const [handle, prefix] of Object.entries(this.tags)) {
          if (tag.startsWith(prefix))
            return handle + escapeTagName(tag.substring(prefix.length));
        }
        return tag[0] === "!" ? tag : `!<${tag}>`;
      }
      toString(doc) {
        const lines = this.yaml.explicit ? [`%YAML ${this.yaml.version || "1.2"}`] : [];
        const tagEntries = Object.entries(this.tags);
        let tagNames;
        if (doc && tagEntries.length > 0 && identity.isNode(doc.contents)) {
          const tags = {};
          visit.visit(doc.contents, (_key, node) => {
            if (identity.isNode(node) && node.tag)
              tags[node.tag] = true;
          });
          tagNames = Object.keys(tags);
        } else
          tagNames = [];
        for (const [handle, prefix] of tagEntries) {
          if (handle === "!!" && prefix === "tag:yaml.org,2002:")
            continue;
          if (!doc || tagNames.some((tn) => tn.startsWith(prefix)))
            lines.push(`%TAG ${handle} ${prefix}`);
        }
        return lines.join("\n");
      }
    };
    Directives.defaultYaml = { explicit: false, version: "1.2" };
    Directives.defaultTags = { "!!": "tag:yaml.org,2002:" };
    exports.Directives = Directives;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/doc/anchors.js
var require_anchors = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/doc/anchors.js"(exports) {
    "use strict";
    var identity = require_identity();
    var visit = require_visit();
    function anchorIsValid(anchor) {
      if (/[\x00-\x19\s,[\]{}]/.test(anchor)) {
        const sa = JSON.stringify(anchor);
        const msg = `Anchor must not contain whitespace or control characters: ${sa}`;
        throw new Error(msg);
      }
      return true;
    }
    function anchorNames(root) {
      const anchors = /* @__PURE__ */ new Set();
      visit.visit(root, {
        Value(_key, node) {
          if (node.anchor)
            anchors.add(node.anchor);
        }
      });
      return anchors;
    }
    function findNewAnchor(prefix, exclude) {
      for (let i = 1; true; ++i) {
        const name = `${prefix}${i}`;
        if (!exclude.has(name))
          return name;
      }
    }
    function createNodeAnchors(doc, prefix) {
      const aliasObjects = [];
      const sourceObjects = /* @__PURE__ */ new Map();
      let prevAnchors = null;
      return {
        onAnchor: (source) => {
          aliasObjects.push(source);
          prevAnchors ?? (prevAnchors = anchorNames(doc));
          const anchor = findNewAnchor(prefix, prevAnchors);
          prevAnchors.add(anchor);
          return anchor;
        },
        /**
         * With circular references, the source node is only resolved after all
         * of its child nodes are. This is why anchors are set only after all of
         * the nodes have been created.
         */
        setAnchors: () => {
          for (const source of aliasObjects) {
            const ref = sourceObjects.get(source);
            if (typeof ref === "object" && ref.anchor && (identity.isScalar(ref.node) || identity.isCollection(ref.node))) {
              ref.node.anchor = ref.anchor;
            } else {
              const error = new Error("Failed to resolve repeated object (this should not happen)");
              error.source = source;
              throw error;
            }
          }
        },
        sourceObjects
      };
    }
    exports.anchorIsValid = anchorIsValid;
    exports.anchorNames = anchorNames;
    exports.createNodeAnchors = createNodeAnchors;
    exports.findNewAnchor = findNewAnchor;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/doc/applyReviver.js
var require_applyReviver = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/doc/applyReviver.js"(exports) {
    "use strict";
    function applyReviver(reviver, obj, key, val) {
      if (val && typeof val === "object") {
        if (Array.isArray(val)) {
          for (let i = 0, len = val.length; i < len; ++i) {
            const v0 = val[i];
            const v1 = applyReviver(reviver, val, String(i), v0);
            if (v1 === void 0)
              delete val[i];
            else if (v1 !== v0)
              val[i] = v1;
          }
        } else if (val instanceof Map) {
          for (const k of Array.from(val.keys())) {
            const v0 = val.get(k);
            const v1 = applyReviver(reviver, val, k, v0);
            if (v1 === void 0)
              val.delete(k);
            else if (v1 !== v0)
              val.set(k, v1);
          }
        } else if (val instanceof Set) {
          for (const v0 of Array.from(val)) {
            const v1 = applyReviver(reviver, val, v0, v0);
            if (v1 === void 0)
              val.delete(v0);
            else if (v1 !== v0) {
              val.delete(v0);
              val.add(v1);
            }
          }
        } else {
          for (const [k, v0] of Object.entries(val)) {
            const v1 = applyReviver(reviver, val, k, v0);
            if (v1 === void 0)
              delete val[k];
            else if (v1 !== v0)
              val[k] = v1;
          }
        }
      }
      return reviver.call(obj, key, val);
    }
    exports.applyReviver = applyReviver;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/nodes/toJS.js
var require_toJS = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/nodes/toJS.js"(exports) {
    "use strict";
    var identity = require_identity();
    function toJS(value, arg, ctx) {
      if (Array.isArray(value))
        return value.map((v, i) => toJS(v, String(i), ctx));
      if (value && typeof value.toJSON === "function") {
        if (!ctx || !identity.hasAnchor(value))
          return value.toJSON(arg, ctx);
        const data = { aliasCount: 0, count: 1, res: void 0 };
        ctx.anchors.set(value, data);
        ctx.onCreate = (res2) => {
          data.res = res2;
          delete ctx.onCreate;
        };
        const res = value.toJSON(arg, ctx);
        if (ctx.onCreate)
          ctx.onCreate(res);
        return res;
      }
      if (typeof value === "bigint" && !ctx?.keep)
        return Number(value);
      return value;
    }
    exports.toJS = toJS;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/nodes/Node.js
var require_Node = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/nodes/Node.js"(exports) {
    "use strict";
    var applyReviver = require_applyReviver();
    var identity = require_identity();
    var toJS = require_toJS();
    var NodeBase = class {
      constructor(type) {
        Object.defineProperty(this, identity.NODE_TYPE, { value: type });
      }
      /** Create a copy of this node.  */
      clone() {
        const copy2 = Object.create(Object.getPrototypeOf(this), Object.getOwnPropertyDescriptors(this));
        if (this.range)
          copy2.range = this.range.slice();
        return copy2;
      }
      /** A plain JavaScript representation of this node. */
      toJS(doc, { mapAsMap, maxAliasCount, onAnchor, reviver } = {}) {
        if (!identity.isDocument(doc))
          throw new TypeError("A document argument is required");
        const ctx = {
          anchors: /* @__PURE__ */ new Map(),
          doc,
          keep: true,
          mapAsMap: mapAsMap === true,
          mapKeyWarned: false,
          maxAliasCount: typeof maxAliasCount === "number" ? maxAliasCount : 100
        };
        const res = toJS.toJS(this, "", ctx);
        if (typeof onAnchor === "function")
          for (const { count, res: res2 } of ctx.anchors.values())
            onAnchor(res2, count);
        return typeof reviver === "function" ? applyReviver.applyReviver(reviver, { "": res }, "", res) : res;
      }
    };
    exports.NodeBase = NodeBase;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/nodes/Alias.js
var require_Alias = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/nodes/Alias.js"(exports) {
    "use strict";
    var anchors = require_anchors();
    var visit = require_visit();
    var identity = require_identity();
    var Node = require_Node();
    var toJS = require_toJS();
    var Alias = class extends Node.NodeBase {
      constructor(source) {
        super(identity.ALIAS);
        this.source = source;
        Object.defineProperty(this, "tag", {
          set() {
            throw new Error("Alias nodes cannot have tags");
          }
        });
      }
      /**
       * Resolve the value of this alias within `doc`, finding the last
       * instance of the `source` anchor before this node.
       */
      resolve(doc, ctx) {
        if (ctx?.maxAliasCount === 0)
          throw new ReferenceError("Alias resolution is disabled");
        let nodes;
        if (ctx?.aliasResolveCache) {
          nodes = ctx.aliasResolveCache;
        } else {
          nodes = [];
          visit.visit(doc, {
            Node: (_key, node) => {
              if (identity.isAlias(node) || identity.hasAnchor(node))
                nodes.push(node);
            }
          });
          if (ctx)
            ctx.aliasResolveCache = nodes;
        }
        let found = void 0;
        for (const node of nodes) {
          if (node === this)
            break;
          if (node.anchor === this.source)
            found = node;
        }
        if (found && ctx) {
          const { anchors: anchors2, doc: doc2, maxAliasCount } = ctx;
          let data = anchors2.get(found);
          if (!data) {
            toJS.toJS(found, null, ctx);
            data = anchors2.get(found);
          }
          if (data?.res === void 0) {
            const msg = "This should not happen: Alias anchor was not resolved?";
            throw new ReferenceError(msg);
          }
          if (maxAliasCount >= 0) {
            data.count += 1;
            if (data.aliasCount === 0)
              data.aliasCount = getAliasCount(doc2, found, anchors2);
            if (data.count * data.aliasCount > maxAliasCount) {
              const msg = "Excessive alias count indicates a resource exhaustion attack";
              throw new ReferenceError(msg);
            }
          }
        }
        return found;
      }
      toJSON(_arg, ctx) {
        if (!ctx)
          return { source: this.source };
        const source = this.resolve(ctx.doc, ctx);
        if (!source) {
          const msg = `Unresolved alias (the anchor must be set before the alias): ${this.source}`;
          throw new ReferenceError(msg);
        }
        return ctx.anchors.get(source).res;
      }
      toString(ctx, _onComment, _onChompKeep) {
        const src = `*${this.source}`;
        if (ctx) {
          anchors.anchorIsValid(this.source);
          if (ctx.options.verifyAliasOrder && !ctx.anchors.has(this.source)) {
            const msg = `Unresolved alias (the anchor must be set before the alias): ${this.source}`;
            throw new Error(msg);
          }
          if (ctx.implicitKey)
            return `${src} `;
        }
        return src;
      }
    };
    function getAliasCount(doc, node, anchors2) {
      if (identity.isAlias(node)) {
        const source = node.resolve(doc);
        const anchor = anchors2 && source && anchors2.get(source);
        return anchor ? anchor.count * anchor.aliasCount : 0;
      } else if (identity.isCollection(node)) {
        let count = 0;
        for (const item of node.items) {
          const c = getAliasCount(doc, item, anchors2);
          if (c > count)
            count = c;
        }
        return count;
      } else if (identity.isPair(node)) {
        const kc = getAliasCount(doc, node.key, anchors2);
        const vc = getAliasCount(doc, node.value, anchors2);
        return Math.max(kc, vc);
      }
      return 1;
    }
    exports.Alias = Alias;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/nodes/Scalar.js
var require_Scalar = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/nodes/Scalar.js"(exports) {
    "use strict";
    var identity = require_identity();
    var Node = require_Node();
    var toJS = require_toJS();
    var isScalarValue = (value) => !value || typeof value !== "function" && typeof value !== "object";
    var Scalar = class extends Node.NodeBase {
      constructor(value) {
        super(identity.SCALAR);
        this.value = value;
      }
      toJSON(arg, ctx) {
        return ctx?.keep ? this.value : toJS.toJS(this.value, arg, ctx);
      }
      toString() {
        return String(this.value);
      }
    };
    Scalar.BLOCK_FOLDED = "BLOCK_FOLDED";
    Scalar.BLOCK_LITERAL = "BLOCK_LITERAL";
    Scalar.PLAIN = "PLAIN";
    Scalar.QUOTE_DOUBLE = "QUOTE_DOUBLE";
    Scalar.QUOTE_SINGLE = "QUOTE_SINGLE";
    exports.Scalar = Scalar;
    exports.isScalarValue = isScalarValue;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/doc/createNode.js
var require_createNode = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/doc/createNode.js"(exports) {
    "use strict";
    var Alias = require_Alias();
    var identity = require_identity();
    var Scalar = require_Scalar();
    var defaultTagPrefix = "tag:yaml.org,2002:";
    function findTagObject(value, tagName, tags) {
      if (tagName) {
        const match = tags.filter((t) => t.tag === tagName);
        const tagObj = match.find((t) => !t.format) ?? match[0];
        if (!tagObj)
          throw new Error(`Tag ${tagName} not found`);
        return tagObj;
      }
      return tags.find((t) => t.identify?.(value) && !t.format);
    }
    function createNode(value, tagName, ctx) {
      if (identity.isDocument(value))
        value = value.contents;
      if (identity.isNode(value))
        return value;
      if (identity.isPair(value)) {
        const map2 = ctx.schema[identity.MAP].createNode?.(ctx.schema, null, ctx);
        map2.items.push(value);
        return map2;
      }
      if (value instanceof String || value instanceof Number || value instanceof Boolean || typeof BigInt !== "undefined" && value instanceof BigInt) {
        value = value.valueOf();
      }
      const { aliasDuplicateObjects, onAnchor, onTagObj, schema, sourceObjects } = ctx;
      let ref = void 0;
      if (aliasDuplicateObjects && value && typeof value === "object") {
        ref = sourceObjects.get(value);
        if (ref) {
          ref.anchor ?? (ref.anchor = onAnchor(value));
          return new Alias.Alias(ref.anchor);
        } else {
          ref = { anchor: null, node: null };
          sourceObjects.set(value, ref);
        }
      }
      if (tagName?.startsWith("!!"))
        tagName = defaultTagPrefix + tagName.slice(2);
      let tagObj = findTagObject(value, tagName, schema.tags);
      if (!tagObj) {
        if (value && typeof value.toJSON === "function") {
          value = value.toJSON();
        }
        if (!value || typeof value !== "object") {
          const node2 = new Scalar.Scalar(value);
          if (ref)
            ref.node = node2;
          return node2;
        }
        tagObj = value instanceof Map ? schema[identity.MAP] : Symbol.iterator in Object(value) ? schema[identity.SEQ] : schema[identity.MAP];
      }
      if (onTagObj) {
        onTagObj(tagObj);
        delete ctx.onTagObj;
      }
      const node = tagObj?.createNode ? tagObj.createNode(ctx.schema, value, ctx) : typeof tagObj?.nodeClass?.from === "function" ? tagObj.nodeClass.from(ctx.schema, value, ctx) : new Scalar.Scalar(value);
      if (tagName)
        node.tag = tagName;
      else if (!tagObj.default)
        node.tag = tagObj.tag;
      if (ref)
        ref.node = node;
      return node;
    }
    exports.createNode = createNode;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/nodes/Collection.js
var require_Collection = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/nodes/Collection.js"(exports) {
    "use strict";
    var createNode = require_createNode();
    var identity = require_identity();
    var Node = require_Node();
    function collectionFromPath(schema, path, value) {
      let v = value;
      for (let i = path.length - 1; i >= 0; --i) {
        const k = path[i];
        if (typeof k === "number" && Number.isInteger(k) && k >= 0) {
          const a = [];
          a[k] = v;
          v = a;
        } else {
          v = /* @__PURE__ */ new Map([[k, v]]);
        }
      }
      return createNode.createNode(v, void 0, {
        aliasDuplicateObjects: false,
        keepUndefined: false,
        onAnchor: () => {
          throw new Error("This should not happen, please report a bug.");
        },
        schema,
        sourceObjects: /* @__PURE__ */ new Map()
      });
    }
    var isEmptyPath = (path) => path == null || typeof path === "object" && !!path[Symbol.iterator]().next().done;
    var Collection = class extends Node.NodeBase {
      constructor(type, schema) {
        super(type);
        Object.defineProperty(this, "schema", {
          value: schema,
          configurable: true,
          enumerable: false,
          writable: true
        });
      }
      /**
       * Create a copy of this collection.
       *
       * @param schema - If defined, overwrites the original's schema
       */
      clone(schema) {
        const copy2 = Object.create(Object.getPrototypeOf(this), Object.getOwnPropertyDescriptors(this));
        if (schema)
          copy2.schema = schema;
        copy2.items = copy2.items.map((it) => identity.isNode(it) || identity.isPair(it) ? it.clone(schema) : it);
        if (this.range)
          copy2.range = this.range.slice();
        return copy2;
      }
      /**
       * Adds a value to the collection. For `!!map` and `!!omap` the value must
       * be a Pair instance or a `{ key, value }` object, which may not have a key
       * that already exists in the map.
       */
      addIn(path, value) {
        if (isEmptyPath(path))
          this.add(value);
        else {
          const [key, ...rest] = path;
          const node = this.get(key, true);
          if (identity.isCollection(node))
            node.addIn(rest, value);
          else if (node === void 0 && this.schema)
            this.set(key, collectionFromPath(this.schema, rest, value));
          else
            throw new Error(`Expected YAML collection at ${key}. Remaining path: ${rest}`);
        }
      }
      /**
       * Removes a value from the collection.
       * @returns `true` if the item was found and removed.
       */
      deleteIn(path) {
        const [key, ...rest] = path;
        if (rest.length === 0)
          return this.delete(key);
        const node = this.get(key, true);
        if (identity.isCollection(node))
          return node.deleteIn(rest);
        else
          throw new Error(`Expected YAML collection at ${key}. Remaining path: ${rest}`);
      }
      /**
       * Returns item at `key`, or `undefined` if not found. By default unwraps
       * scalar values from their surrounding node; to disable set `keepScalar` to
       * `true` (collections are always returned intact).
       */
      getIn(path, keepScalar) {
        const [key, ...rest] = path;
        const node = this.get(key, true);
        if (rest.length === 0)
          return !keepScalar && identity.isScalar(node) ? node.value : node;
        else
          return identity.isCollection(node) ? node.getIn(rest, keepScalar) : void 0;
      }
      hasAllNullValues(allowScalar) {
        return this.items.every((node) => {
          if (!identity.isPair(node))
            return false;
          const n = node.value;
          return n == null || allowScalar && identity.isScalar(n) && n.value == null && !n.commentBefore && !n.comment && !n.tag;
        });
      }
      /**
       * Checks if the collection includes a value with the key `key`.
       */
      hasIn(path) {
        const [key, ...rest] = path;
        if (rest.length === 0)
          return this.has(key);
        const node = this.get(key, true);
        return identity.isCollection(node) ? node.hasIn(rest) : false;
      }
      /**
       * Sets a value in this collection. For `!!set`, `value` needs to be a
       * boolean to add/remove the item from the set.
       */
      setIn(path, value) {
        const [key, ...rest] = path;
        if (rest.length === 0) {
          this.set(key, value);
        } else {
          const node = this.get(key, true);
          if (identity.isCollection(node))
            node.setIn(rest, value);
          else if (node === void 0 && this.schema)
            this.set(key, collectionFromPath(this.schema, rest, value));
          else
            throw new Error(`Expected YAML collection at ${key}. Remaining path: ${rest}`);
        }
      }
    };
    exports.Collection = Collection;
    exports.collectionFromPath = collectionFromPath;
    exports.isEmptyPath = isEmptyPath;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/stringify/stringifyComment.js
var require_stringifyComment = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/stringify/stringifyComment.js"(exports) {
    "use strict";
    var stringifyComment = (str3) => str3.replace(/^(?!$)(?: $)?/gm, "#");
    function indentComment(comment, indent) {
      if (/^\n+$/.test(comment))
        return comment.substring(1);
      return indent ? comment.replace(/^(?! *$)/gm, indent) : comment;
    }
    var lineComment = (str3, indent, comment) => str3.endsWith("\n") ? indentComment(comment, indent) : comment.includes("\n") ? "\n" + indentComment(comment, indent) : (str3.endsWith(" ") ? "" : " ") + comment;
    exports.indentComment = indentComment;
    exports.lineComment = lineComment;
    exports.stringifyComment = stringifyComment;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/stringify/foldFlowLines.js
var require_foldFlowLines = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/stringify/foldFlowLines.js"(exports) {
    "use strict";
    var FOLD_FLOW = "flow";
    var FOLD_BLOCK = "block";
    var FOLD_QUOTED = "quoted";
    function foldFlowLines(text2, indent, mode = "flow", { indentAtStart, lineWidth = 80, minContentWidth = 20, onFold, onOverflow } = {}) {
      if (!lineWidth || lineWidth < 0)
        return text2;
      if (lineWidth < minContentWidth)
        minContentWidth = 0;
      const endStep = Math.max(1 + minContentWidth, 1 + lineWidth - indent.length);
      if (text2.length <= endStep)
        return text2;
      const folds = [];
      const escapedFolds = {};
      let end = lineWidth - indent.length;
      if (typeof indentAtStart === "number") {
        if (indentAtStart > lineWidth - Math.max(2, minContentWidth))
          folds.push(0);
        else
          end = lineWidth - indentAtStart;
      }
      let split = void 0;
      let prev = void 0;
      let overflow = false;
      let i = -1;
      let escStart = -1;
      let escEnd = -1;
      if (mode === FOLD_BLOCK) {
        i = consumeMoreIndentedLines(text2, i, indent.length);
        if (i !== -1)
          end = i + endStep;
      }
      for (let ch; ch = text2[i += 1]; ) {
        if (mode === FOLD_QUOTED && ch === "\\") {
          escStart = i;
          switch (text2[i + 1]) {
            case "x":
              i += 3;
              break;
            case "u":
              i += 5;
              break;
            case "U":
              i += 9;
              break;
            default:
              i += 1;
          }
          escEnd = i;
        }
        if (ch === "\n") {
          if (mode === FOLD_BLOCK)
            i = consumeMoreIndentedLines(text2, i, indent.length);
          end = i + indent.length + endStep;
          split = void 0;
        } else {
          if (ch === " " && prev && prev !== " " && prev !== "\n" && prev !== "	") {
            const next = text2[i + 1];
            if (next && next !== " " && next !== "\n" && next !== "	")
              split = i;
          }
          if (i >= end) {
            if (split) {
              folds.push(split);
              end = split + endStep;
              split = void 0;
            } else if (mode === FOLD_QUOTED) {
              while (prev === " " || prev === "	") {
                prev = ch;
                ch = text2[i += 1];
                overflow = true;
              }
              const j = i > escEnd + 1 ? i - 2 : escStart - 1;
              if (escapedFolds[j])
                return text2;
              folds.push(j);
              escapedFolds[j] = true;
              end = j + endStep;
              split = void 0;
            } else {
              overflow = true;
            }
          }
        }
        prev = ch;
      }
      if (overflow && onOverflow)
        onOverflow();
      if (folds.length === 0)
        return text2;
      if (onFold)
        onFold();
      let res = text2.slice(0, folds[0]);
      for (let i2 = 0; i2 < folds.length; ++i2) {
        const fold = folds[i2];
        const end2 = folds[i2 + 1] || text2.length;
        if (fold === 0)
          res = `
${indent}${text2.slice(0, end2)}`;
        else {
          if (mode === FOLD_QUOTED && escapedFolds[fold])
            res += `${text2[fold]}\\`;
          res += `
${indent}${text2.slice(fold + 1, end2)}`;
        }
      }
      return res;
    }
    function consumeMoreIndentedLines(text2, i, indent) {
      let end = i;
      let start = i + 1;
      let ch = text2[start];
      while (ch === " " || ch === "	") {
        if (i < start + indent) {
          ch = text2[++i];
        } else {
          do {
            ch = text2[++i];
          } while (ch && ch !== "\n");
          end = i;
          start = i + 1;
          ch = text2[start];
        }
      }
      return end;
    }
    exports.FOLD_BLOCK = FOLD_BLOCK;
    exports.FOLD_FLOW = FOLD_FLOW;
    exports.FOLD_QUOTED = FOLD_QUOTED;
    exports.foldFlowLines = foldFlowLines;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/stringify/stringifyString.js
var require_stringifyString = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/stringify/stringifyString.js"(exports) {
    "use strict";
    var Scalar = require_Scalar();
    var foldFlowLines = require_foldFlowLines();
    var getFoldOptions = (ctx, isBlock) => ({
      indentAtStart: isBlock ? ctx.indent.length : ctx.indentAtStart,
      lineWidth: ctx.options.lineWidth,
      minContentWidth: ctx.options.minContentWidth
    });
    var containsDocumentMarker = (str3) => /^(%|---|\.\.\.)/m.test(str3);
    function lineLengthOverLimit(str3, lineWidth, indentLength) {
      if (!lineWidth || lineWidth < 0)
        return false;
      const limit = lineWidth - indentLength;
      const strLen = str3.length;
      if (strLen <= limit)
        return false;
      for (let i = 0, start = 0; i < strLen; ++i) {
        if (str3[i] === "\n") {
          if (i - start > limit)
            return true;
          start = i + 1;
          if (strLen - start <= limit)
            return false;
        }
      }
      return true;
    }
    function doubleQuotedString(value, ctx) {
      const json = JSON.stringify(value);
      if (ctx.options.doubleQuotedAsJSON)
        return json;
      const { implicitKey } = ctx;
      const minMultiLineLength = ctx.options.doubleQuotedMinMultiLineLength;
      const indent = ctx.indent || (containsDocumentMarker(value) ? "  " : "");
      let str3 = "";
      let start = 0;
      for (let i = 0, ch = json[i]; ch; ch = json[++i]) {
        if (ch === " " && json[i + 1] === "\\" && json[i + 2] === "n") {
          str3 += json.slice(start, i) + "\\ ";
          i += 1;
          start = i;
          ch = "\\";
        }
        if (ch === "\\")
          switch (json[i + 1]) {
            case "u":
              {
                str3 += json.slice(start, i);
                const code = json.substr(i + 2, 4);
                switch (code) {
                  case "0000":
                    str3 += "\\0";
                    break;
                  case "0007":
                    str3 += "\\a";
                    break;
                  case "000b":
                    str3 += "\\v";
                    break;
                  case "001b":
                    str3 += "\\e";
                    break;
                  case "0085":
                    str3 += "\\N";
                    break;
                  case "00a0":
                    str3 += "\\_";
                    break;
                  case "2028":
                    str3 += "\\L";
                    break;
                  case "2029":
                    str3 += "\\P";
                    break;
                  default:
                    if (code.substr(0, 2) === "00")
                      str3 += "\\x" + code.substr(2);
                    else
                      str3 += json.substr(i, 6);
                }
                i += 5;
                start = i + 1;
              }
              break;
            case "n":
              if (implicitKey || json[i + 2] === '"' || json.length < minMultiLineLength) {
                i += 1;
              } else {
                str3 += json.slice(start, i) + "\n\n";
                while (json[i + 2] === "\\" && json[i + 3] === "n" && json[i + 4] !== '"') {
                  str3 += "\n";
                  i += 2;
                }
                str3 += indent;
                if (json[i + 2] === " ")
                  str3 += "\\";
                i += 1;
                start = i + 1;
              }
              break;
            default:
              i += 1;
          }
      }
      str3 = start ? str3 + json.slice(start) : json;
      return implicitKey ? str3 : foldFlowLines.foldFlowLines(str3, indent, foldFlowLines.FOLD_QUOTED, getFoldOptions(ctx, false));
    }
    function singleQuotedString(value, ctx) {
      if (ctx.options.singleQuote === false || ctx.implicitKey && value.includes("\n") || /[ \t]\n|\n[ \t]/.test(value))
        return doubleQuotedString(value, ctx);
      const indent = ctx.indent || (containsDocumentMarker(value) ? "  " : "");
      const res = "'" + value.replace(/'/g, "''").replace(/\n+/g, `$&
${indent}`) + "'";
      return ctx.implicitKey ? res : foldFlowLines.foldFlowLines(res, indent, foldFlowLines.FOLD_FLOW, getFoldOptions(ctx, false));
    }
    function quotedString(value, ctx) {
      const { singleQuote } = ctx.options;
      let qs;
      if (singleQuote === false)
        qs = doubleQuotedString;
      else {
        const hasDouble = value.includes('"');
        const hasSingle = value.includes("'");
        if (hasDouble && !hasSingle)
          qs = singleQuotedString;
        else if (hasSingle && !hasDouble)
          qs = doubleQuotedString;
        else
          qs = singleQuote ? singleQuotedString : doubleQuotedString;
      }
      return qs(value, ctx);
    }
    var blockEndNewlines;
    try {
      blockEndNewlines = new RegExp("(^|(?<!\n))\n+(?!\n|$)", "g");
    } catch {
      blockEndNewlines = /\n+(?!\n|$)/g;
    }
    function blockString({ comment, type, value }, ctx, onComment, onChompKeep) {
      const { blockQuote, commentString, lineWidth } = ctx.options;
      if (!blockQuote || /\n[\t ]+$/.test(value)) {
        return quotedString(value, ctx);
      }
      const indent = ctx.indent || (ctx.forceBlockIndent || containsDocumentMarker(value) ? "  " : "");
      const literal2 = blockQuote === "literal" ? true : blockQuote === "folded" || type === Scalar.Scalar.BLOCK_FOLDED ? false : type === Scalar.Scalar.BLOCK_LITERAL ? true : !lineLengthOverLimit(value, lineWidth, indent.length);
      if (!value)
        return literal2 ? "|\n" : ">\n";
      let chomp;
      let endStart;
      for (endStart = value.length; endStart > 0; --endStart) {
        const ch = value[endStart - 1];
        if (ch !== "\n" && ch !== "	" && ch !== " ")
          break;
      }
      let end = value.substring(endStart);
      const endNlPos = end.indexOf("\n");
      if (endNlPos === -1) {
        chomp = "-";
      } else if (value === end || endNlPos !== end.length - 1) {
        chomp = "+";
        if (onChompKeep)
          onChompKeep();
      } else {
        chomp = "";
      }
      if (end) {
        value = value.slice(0, -end.length);
        if (end[end.length - 1] === "\n")
          end = end.slice(0, -1);
        end = end.replace(blockEndNewlines, `$&${indent}`);
      }
      let startWithSpace = false;
      let startEnd;
      let startNlPos = -1;
      for (startEnd = 0; startEnd < value.length; ++startEnd) {
        const ch = value[startEnd];
        if (ch === " ")
          startWithSpace = true;
        else if (ch === "\n")
          startNlPos = startEnd;
        else
          break;
      }
      let start = value.substring(0, startNlPos < startEnd ? startNlPos + 1 : startEnd);
      if (start) {
        value = value.substring(start.length);
        start = start.replace(/\n+/g, `$&${indent}`);
      }
      const indentSize = indent ? "2" : "1";
      let header = (startWithSpace ? indentSize : "") + chomp;
      if (comment) {
        header += " " + commentString(comment.replace(/ ?[\r\n]+/g, " "));
        if (onComment)
          onComment();
      }
      if (!literal2) {
        const foldedValue = value.replace(/\n+/g, "\n$&").replace(/(?:^|\n)([\t ].*)(?:([\n\t ]*)\n(?![\n\t ]))?/g, "$1$2").replace(/\n+/g, `$&${indent}`);
        let literalFallback = false;
        const foldOptions = getFoldOptions(ctx, true);
        if (blockQuote !== "folded" && type !== Scalar.Scalar.BLOCK_FOLDED) {
          foldOptions.onOverflow = () => {
            literalFallback = true;
          };
        }
        const body = foldFlowLines.foldFlowLines(`${start}${foldedValue}${end}`, indent, foldFlowLines.FOLD_BLOCK, foldOptions);
        if (!literalFallback)
          return `>${header}
${indent}${body}`;
      }
      value = value.replace(/\n+/g, `$&${indent}`);
      return `|${header}
${indent}${start}${value}${end}`;
    }
    function plainString(item, ctx, onComment, onChompKeep) {
      const { type, value } = item;
      const { actualString, implicitKey, indent, indentStep, inFlow } = ctx;
      if (implicitKey && value.includes("\n") || inFlow && /[[\]{},]/.test(value)) {
        return quotedString(value, ctx);
      }
      if (/^[\n\t ,[\]{}#&*!|>'"%@`]|^[?-]$|^[?-][ \t]|[\n:][ \t]|[ \t]\n|[\n\t ]#|[\n\t :]$/.test(value)) {
        return implicitKey || inFlow || !value.includes("\n") ? quotedString(value, ctx) : blockString(item, ctx, onComment, onChompKeep);
      }
      if (!implicitKey && !inFlow && type !== Scalar.Scalar.PLAIN && value.includes("\n")) {
        return blockString(item, ctx, onComment, onChompKeep);
      }
      if (containsDocumentMarker(value)) {
        if (indent === "") {
          ctx.forceBlockIndent = true;
          return blockString(item, ctx, onComment, onChompKeep);
        } else if (implicitKey && indent === indentStep) {
          return quotedString(value, ctx);
        }
      }
      const str3 = value.replace(/\n+/g, `$&
${indent}`);
      if (actualString) {
        const test = (tag) => tag.default && tag.tag !== "tag:yaml.org,2002:str" && tag.test?.test(str3);
        const { compat, tags } = ctx.doc.schema;
        if (tags.some(test) || compat?.some(test))
          return quotedString(value, ctx);
      }
      return implicitKey ? str3 : foldFlowLines.foldFlowLines(str3, indent, foldFlowLines.FOLD_FLOW, getFoldOptions(ctx, false));
    }
    function stringifyString(item, ctx, onComment, onChompKeep) {
      const { implicitKey, inFlow } = ctx;
      const ss = typeof item.value === "string" ? item : Object.assign({}, item, { value: String(item.value) });
      let { type } = item;
      if (type !== Scalar.Scalar.QUOTE_DOUBLE) {
        if (/[\x00-\x08\x0b-\x1f\x7f-\x9f\u{D800}-\u{DFFF}]/u.test(ss.value))
          type = Scalar.Scalar.QUOTE_DOUBLE;
      }
      const _stringify = (_type) => {
        switch (_type) {
          case Scalar.Scalar.BLOCK_FOLDED:
          case Scalar.Scalar.BLOCK_LITERAL:
            return implicitKey || inFlow ? quotedString(ss.value, ctx) : blockString(ss, ctx, onComment, onChompKeep);
          case Scalar.Scalar.QUOTE_DOUBLE:
            return doubleQuotedString(ss.value, ctx);
          case Scalar.Scalar.QUOTE_SINGLE:
            return singleQuotedString(ss.value, ctx);
          case Scalar.Scalar.PLAIN:
            return plainString(ss, ctx, onComment, onChompKeep);
          default:
            return null;
        }
      };
      let res = _stringify(type);
      if (res === null) {
        const { defaultKeyType, defaultStringType } = ctx.options;
        const t = implicitKey && defaultKeyType || defaultStringType;
        res = _stringify(t);
        if (res === null)
          throw new Error(`Unsupported default string type ${t}`);
      }
      return res;
    }
    exports.stringifyString = stringifyString;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/stringify/stringify.js
var require_stringify = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/stringify/stringify.js"(exports) {
    "use strict";
    var anchors = require_anchors();
    var identity = require_identity();
    var stringifyComment = require_stringifyComment();
    var stringifyString = require_stringifyString();
    function createStringifyContext(doc, options) {
      const opt = Object.assign({
        blockQuote: true,
        commentString: stringifyComment.stringifyComment,
        defaultKeyType: null,
        defaultStringType: "PLAIN",
        directives: null,
        doubleQuotedAsJSON: false,
        doubleQuotedMinMultiLineLength: 40,
        falseStr: "false",
        flowCollectionPadding: true,
        indentSeq: true,
        lineWidth: 80,
        minContentWidth: 20,
        nullStr: "null",
        simpleKeys: false,
        singleQuote: null,
        trailingComma: false,
        trueStr: "true",
        verifyAliasOrder: true
      }, doc.schema.toStringOptions, options);
      let inFlow;
      switch (opt.collectionStyle) {
        case "block":
          inFlow = false;
          break;
        case "flow":
          inFlow = true;
          break;
        default:
          inFlow = null;
      }
      return {
        anchors: /* @__PURE__ */ new Set(),
        doc,
        flowCollectionPadding: opt.flowCollectionPadding ? " " : "",
        indent: "",
        indentStep: typeof opt.indent === "number" ? " ".repeat(opt.indent) : "  ",
        inFlow,
        options: opt
      };
    }
    function getTagObject(tags, item) {
      if (item.tag) {
        const match = tags.filter((t) => t.tag === item.tag);
        if (match.length > 0)
          return match.find((t) => t.format === item.format) ?? match[0];
      }
      let tagObj = void 0;
      let obj;
      if (identity.isScalar(item)) {
        obj = item.value;
        let match = tags.filter((t) => t.identify?.(obj));
        if (match.length > 1) {
          const testMatch = match.filter((t) => t.test);
          if (testMatch.length > 0)
            match = testMatch;
        }
        tagObj = match.find((t) => t.format === item.format) ?? match.find((t) => !t.format);
      } else {
        obj = item;
        tagObj = tags.find((t) => t.nodeClass && obj instanceof t.nodeClass);
      }
      if (!tagObj) {
        const name = obj?.constructor?.name ?? (obj === null ? "null" : typeof obj);
        throw new Error(`Tag not resolved for ${name} value`);
      }
      return tagObj;
    }
    function stringifyProps(node, tagObj, { anchors: anchors$1, doc }) {
      if (!doc.directives)
        return "";
      const props = [];
      const anchor = (identity.isScalar(node) || identity.isCollection(node)) && node.anchor;
      if (anchor && anchors.anchorIsValid(anchor)) {
        anchors$1.add(anchor);
        props.push(`&${anchor}`);
      }
      const tag = node.tag ?? (tagObj.default ? null : tagObj.tag);
      if (tag)
        props.push(doc.directives.tagString(tag));
      return props.join(" ");
    }
    function stringify2(item, ctx, onComment, onChompKeep) {
      if (identity.isPair(item))
        return item.toString(ctx, onComment, onChompKeep);
      if (identity.isAlias(item)) {
        if (ctx.doc.directives)
          return item.toString(ctx);
        if (ctx.resolvedAliases?.has(item)) {
          throw new TypeError(`Cannot stringify circular structure without alias nodes`);
        } else {
          if (ctx.resolvedAliases)
            ctx.resolvedAliases.add(item);
          else
            ctx.resolvedAliases = /* @__PURE__ */ new Set([item]);
          item = item.resolve(ctx.doc);
        }
      }
      let tagObj = void 0;
      const node = identity.isNode(item) ? item : ctx.doc.createNode(item, { onTagObj: (o) => tagObj = o });
      tagObj ?? (tagObj = getTagObject(ctx.doc.schema.tags, node));
      const props = stringifyProps(node, tagObj, ctx);
      if (props.length > 0)
        ctx.indentAtStart = (ctx.indentAtStart ?? 0) + props.length + 1;
      const str3 = typeof tagObj.stringify === "function" ? tagObj.stringify(node, ctx, onComment, onChompKeep) : identity.isScalar(node) ? stringifyString.stringifyString(node, ctx, onComment, onChompKeep) : node.toString(ctx, onComment, onChompKeep);
      if (!props)
        return str3;
      return identity.isScalar(node) || str3[0] === "{" || str3[0] === "[" ? `${props} ${str3}` : `${props}
${ctx.indent}${str3}`;
    }
    exports.createStringifyContext = createStringifyContext;
    exports.stringify = stringify2;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/stringify/stringifyPair.js
var require_stringifyPair = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/stringify/stringifyPair.js"(exports) {
    "use strict";
    var identity = require_identity();
    var Scalar = require_Scalar();
    var stringify2 = require_stringify();
    var stringifyComment = require_stringifyComment();
    function stringifyPair({ key, value }, ctx, onComment, onChompKeep) {
      const { allNullValues, doc, indent, indentStep, options: { commentString, indentSeq, simpleKeys } } = ctx;
      let keyComment = identity.isNode(key) && key.comment || null;
      if (simpleKeys) {
        if (keyComment) {
          throw new Error("With simple keys, key nodes cannot have comments");
        }
        if (identity.isCollection(key) || !identity.isNode(key) && typeof key === "object") {
          const msg = "With simple keys, collection cannot be used as a key value";
          throw new Error(msg);
        }
      }
      let explicitKey = !simpleKeys && (!key || keyComment && value == null && !ctx.inFlow || identity.isCollection(key) || (identity.isScalar(key) ? key.type === Scalar.Scalar.BLOCK_FOLDED || key.type === Scalar.Scalar.BLOCK_LITERAL : typeof key === "object"));
      ctx = Object.assign({}, ctx, {
        allNullValues: false,
        implicitKey: !explicitKey && (simpleKeys || !allNullValues),
        indent: indent + indentStep
      });
      let keyCommentDone = false;
      let chompKeep = false;
      let str3 = stringify2.stringify(key, ctx, () => keyCommentDone = true, () => chompKeep = true);
      if (!explicitKey && !ctx.inFlow && str3.length > 1024) {
        if (simpleKeys)
          throw new Error("With simple keys, single line scalar must not span more than 1024 characters");
        explicitKey = true;
      }
      if (ctx.inFlow) {
        if (allNullValues || value == null) {
          if (keyCommentDone && onComment)
            onComment();
          return str3 === "" ? "?" : explicitKey ? `? ${str3}` : str3;
        }
      } else if (allNullValues && !simpleKeys || value == null && explicitKey) {
        str3 = `? ${str3}`;
        if (keyComment && !keyCommentDone) {
          str3 += stringifyComment.lineComment(str3, ctx.indent, commentString(keyComment));
        } else if (chompKeep && onChompKeep)
          onChompKeep();
        return str3;
      }
      if (keyCommentDone)
        keyComment = null;
      if (explicitKey) {
        if (keyComment)
          str3 += stringifyComment.lineComment(str3, ctx.indent, commentString(keyComment));
        str3 = `? ${str3}
${indent}:`;
      } else {
        str3 = `${str3}:`;
        if (keyComment)
          str3 += stringifyComment.lineComment(str3, ctx.indent, commentString(keyComment));
      }
      let vsb, vcb, valueComment;
      if (identity.isNode(value)) {
        vsb = !!value.spaceBefore;
        vcb = value.commentBefore;
        valueComment = value.comment;
      } else {
        vsb = false;
        vcb = null;
        valueComment = null;
        if (value && typeof value === "object")
          value = doc.createNode(value);
      }
      ctx.implicitKey = false;
      if (!explicitKey && !keyComment && identity.isScalar(value))
        ctx.indentAtStart = str3.length + 1;
      chompKeep = false;
      if (!indentSeq && indentStep.length >= 2 && !ctx.inFlow && !explicitKey && identity.isSeq(value) && !value.flow && !value.tag && !value.anchor) {
        ctx.indent = ctx.indent.substring(2);
      }
      let valueCommentDone = false;
      const valueStr = stringify2.stringify(value, ctx, () => valueCommentDone = true, () => chompKeep = true);
      let ws = " ";
      if (keyComment || vsb || vcb) {
        ws = vsb ? "\n" : "";
        if (vcb) {
          const cs = commentString(vcb);
          ws += `
${stringifyComment.indentComment(cs, ctx.indent)}`;
        }
        if (valueStr === "" && !ctx.inFlow) {
          if (ws === "\n" && valueComment)
            ws = "\n\n";
        } else {
          ws += `
${ctx.indent}`;
        }
      } else if (!explicitKey && identity.isCollection(value)) {
        const vs0 = valueStr[0];
        const nl0 = valueStr.indexOf("\n");
        const hasNewline = nl0 !== -1;
        const flow = ctx.inFlow ?? value.flow ?? value.items.length === 0;
        if (hasNewline || !flow) {
          let hasPropsLine = false;
          if (hasNewline && (vs0 === "&" || vs0 === "!")) {
            let sp0 = valueStr.indexOf(" ");
            if (vs0 === "&" && sp0 !== -1 && sp0 < nl0 && valueStr[sp0 + 1] === "!") {
              sp0 = valueStr.indexOf(" ", sp0 + 1);
            }
            if (sp0 === -1 || nl0 < sp0)
              hasPropsLine = true;
          }
          if (!hasPropsLine)
            ws = `
${ctx.indent}`;
        }
      } else if (valueStr === "" || valueStr[0] === "\n") {
        ws = "";
      }
      str3 += ws + valueStr;
      if (ctx.inFlow) {
        if (valueCommentDone && onComment)
          onComment();
      } else if (valueComment && !valueCommentDone) {
        str3 += stringifyComment.lineComment(str3, ctx.indent, commentString(valueComment));
      } else if (chompKeep && onChompKeep) {
        onChompKeep();
      }
      return str3;
    }
    exports.stringifyPair = stringifyPair;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/log.js
var require_log = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/log.js"(exports) {
    "use strict";
    var node_process = __require("process");
    function debug(logLevel, ...messages) {
      if (logLevel === "debug")
        console.log(...messages);
    }
    function warn(logLevel, warning) {
      if (logLevel === "debug" || logLevel === "warn") {
        if (typeof node_process.emitWarning === "function")
          node_process.emitWarning(warning);
        else
          console.warn(warning);
      }
    }
    exports.debug = debug;
    exports.warn = warn;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/yaml-1.1/merge.js
var require_merge = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/yaml-1.1/merge.js"(exports) {
    "use strict";
    var identity = require_identity();
    var Scalar = require_Scalar();
    var MERGE_KEY = "<<";
    var merge = {
      identify: (value) => value === MERGE_KEY || typeof value === "symbol" && value.description === MERGE_KEY,
      default: "key",
      tag: "tag:yaml.org,2002:merge",
      test: /^<<$/,
      resolve: () => Object.assign(new Scalar.Scalar(Symbol(MERGE_KEY)), {
        addToJSMap: addMergeToJSMap
      }),
      stringify: () => MERGE_KEY
    };
    var isMergeKey = (ctx, key) => (merge.identify(key) || identity.isScalar(key) && (!key.type || key.type === Scalar.Scalar.PLAIN) && merge.identify(key.value)) && ctx?.doc.schema.tags.some((tag) => tag.tag === merge.tag && tag.default);
    function addMergeToJSMap(ctx, map2, value) {
      const source = resolveAliasValue(ctx, value);
      if (identity.isSeq(source))
        for (const it of source.items)
          mergeValue(ctx, map2, it);
      else if (Array.isArray(source))
        for (const it of source)
          mergeValue(ctx, map2, it);
      else
        mergeValue(ctx, map2, source);
    }
    function mergeValue(ctx, map2, value) {
      const source = resolveAliasValue(ctx, value);
      if (!identity.isMap(source))
        throw new Error("Merge sources must be maps or map aliases");
      const srcMap = source.toJSON(null, ctx, Map);
      for (const [key, value2] of srcMap) {
        if (map2 instanceof Map) {
          if (!map2.has(key))
            map2.set(key, value2);
        } else if (map2 instanceof Set) {
          map2.add(key);
        } else if (!Object.prototype.hasOwnProperty.call(map2, key)) {
          Object.defineProperty(map2, key, {
            value: value2,
            writable: true,
            enumerable: true,
            configurable: true
          });
        }
      }
      return map2;
    }
    function resolveAliasValue(ctx, value) {
      return ctx && identity.isAlias(value) ? value.resolve(ctx.doc, ctx) : value;
    }
    exports.addMergeToJSMap = addMergeToJSMap;
    exports.isMergeKey = isMergeKey;
    exports.merge = merge;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/nodes/addPairToJSMap.js
var require_addPairToJSMap = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/nodes/addPairToJSMap.js"(exports) {
    "use strict";
    var log = require_log();
    var merge = require_merge();
    var stringify2 = require_stringify();
    var identity = require_identity();
    var toJS = require_toJS();
    function addPairToJSMap(ctx, map2, { key, value }) {
      if (identity.isNode(key) && key.addToJSMap)
        key.addToJSMap(ctx, map2, value);
      else if (merge.isMergeKey(ctx, key))
        merge.addMergeToJSMap(ctx, map2, value);
      else {
        const jsKey = toJS.toJS(key, "", ctx);
        if (map2 instanceof Map) {
          map2.set(jsKey, toJS.toJS(value, jsKey, ctx));
        } else if (map2 instanceof Set) {
          map2.add(jsKey);
        } else {
          const stringKey = stringifyKey(key, jsKey, ctx);
          const jsValue = toJS.toJS(value, stringKey, ctx);
          if (stringKey in map2)
            Object.defineProperty(map2, stringKey, {
              value: jsValue,
              writable: true,
              enumerable: true,
              configurable: true
            });
          else
            map2[stringKey] = jsValue;
        }
      }
      return map2;
    }
    function stringifyKey(key, jsKey, ctx) {
      if (jsKey === null)
        return "";
      if (typeof jsKey !== "object")
        return String(jsKey);
      if (identity.isNode(key) && ctx?.doc) {
        const strCtx = stringify2.createStringifyContext(ctx.doc, {});
        strCtx.anchors = /* @__PURE__ */ new Set();
        for (const node of ctx.anchors.keys())
          strCtx.anchors.add(node.anchor);
        strCtx.inFlow = true;
        strCtx.inStringifyKey = true;
        const strKey = key.toString(strCtx);
        if (!ctx.mapKeyWarned) {
          let jsonStr = JSON.stringify(strKey);
          if (jsonStr.length > 40)
            jsonStr = jsonStr.substring(0, 36) + '..."';
          log.warn(ctx.doc.options.logLevel, `Keys with collection values will be stringified due to JS Object restrictions: ${jsonStr}. Set mapAsMap: true to use object keys.`);
          ctx.mapKeyWarned = true;
        }
        return strKey;
      }
      return JSON.stringify(jsKey);
    }
    exports.addPairToJSMap = addPairToJSMap;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/nodes/Pair.js
var require_Pair = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/nodes/Pair.js"(exports) {
    "use strict";
    var createNode = require_createNode();
    var stringifyPair = require_stringifyPair();
    var addPairToJSMap = require_addPairToJSMap();
    var identity = require_identity();
    function createPair(key, value, ctx) {
      const k = createNode.createNode(key, void 0, ctx);
      const v = createNode.createNode(value, void 0, ctx);
      return new Pair(k, v);
    }
    var Pair = class _Pair {
      constructor(key, value = null) {
        Object.defineProperty(this, identity.NODE_TYPE, { value: identity.PAIR });
        this.key = key;
        this.value = value;
      }
      clone(schema) {
        let { key, value } = this;
        if (identity.isNode(key))
          key = key.clone(schema);
        if (identity.isNode(value))
          value = value.clone(schema);
        return new _Pair(key, value);
      }
      toJSON(_, ctx) {
        const pair = ctx?.mapAsMap ? /* @__PURE__ */ new Map() : {};
        return addPairToJSMap.addPairToJSMap(ctx, pair, this);
      }
      toString(ctx, onComment, onChompKeep) {
        return ctx?.doc ? stringifyPair.stringifyPair(this, ctx, onComment, onChompKeep) : JSON.stringify(this);
      }
    };
    exports.Pair = Pair;
    exports.createPair = createPair;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/stringify/stringifyCollection.js
var require_stringifyCollection = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/stringify/stringifyCollection.js"(exports) {
    "use strict";
    var identity = require_identity();
    var stringify2 = require_stringify();
    var stringifyComment = require_stringifyComment();
    function stringifyCollection(collection, ctx, options) {
      const flow = ctx.inFlow ?? collection.flow;
      const stringify3 = flow ? stringifyFlowCollection : stringifyBlockCollection;
      return stringify3(collection, ctx, options);
    }
    function stringifyBlockCollection({ comment, items }, ctx, { blockItemPrefix, flowChars, itemIndent, onChompKeep, onComment }) {
      const { indent, options: { commentString } } = ctx;
      const itemCtx = Object.assign({}, ctx, { indent: itemIndent, type: null });
      let chompKeep = false;
      const lines = [];
      for (let i = 0; i < items.length; ++i) {
        const item = items[i];
        let comment2 = null;
        if (identity.isNode(item)) {
          if (!chompKeep && item.spaceBefore)
            lines.push("");
          addCommentBefore(ctx, lines, item.commentBefore, chompKeep);
          if (item.comment)
            comment2 = item.comment;
        } else if (identity.isPair(item)) {
          const ik = identity.isNode(item.key) ? item.key : null;
          if (ik) {
            if (!chompKeep && ik.spaceBefore)
              lines.push("");
            addCommentBefore(ctx, lines, ik.commentBefore, chompKeep);
          }
        }
        chompKeep = false;
        let str4 = stringify2.stringify(item, itemCtx, () => comment2 = null, () => chompKeep = true);
        if (comment2)
          str4 += stringifyComment.lineComment(str4, itemIndent, commentString(comment2));
        if (chompKeep && comment2)
          chompKeep = false;
        lines.push(blockItemPrefix + str4);
      }
      let str3;
      if (lines.length === 0) {
        str3 = flowChars.start + flowChars.end;
      } else {
        str3 = lines[0];
        for (let i = 1; i < lines.length; ++i) {
          const line = lines[i];
          str3 += line ? `
${indent}${line}` : "\n";
        }
      }
      if (comment) {
        str3 += "\n" + stringifyComment.indentComment(commentString(comment), indent);
        if (onComment)
          onComment();
      } else if (chompKeep && onChompKeep)
        onChompKeep();
      return str3;
    }
    function stringifyFlowCollection({ items }, ctx, { flowChars, itemIndent }) {
      const { indent, indentStep, flowCollectionPadding: fcPadding, options: { commentString } } = ctx;
      itemIndent += indentStep;
      const itemCtx = Object.assign({}, ctx, {
        indent: itemIndent,
        inFlow: true,
        type: null
      });
      let reqNewline = false;
      let linesAtValue = 0;
      const lines = [];
      for (let i = 0; i < items.length; ++i) {
        const item = items[i];
        let comment = null;
        if (identity.isNode(item)) {
          if (item.spaceBefore)
            lines.push("");
          addCommentBefore(ctx, lines, item.commentBefore, false);
          if (item.comment)
            comment = item.comment;
        } else if (identity.isPair(item)) {
          const ik = identity.isNode(item.key) ? item.key : null;
          if (ik) {
            if (ik.spaceBefore)
              lines.push("");
            addCommentBefore(ctx, lines, ik.commentBefore, false);
            if (ik.comment)
              reqNewline = true;
          }
          const iv = identity.isNode(item.value) ? item.value : null;
          if (iv) {
            if (iv.comment)
              comment = iv.comment;
            if (iv.commentBefore)
              reqNewline = true;
          } else if (item.value == null && ik?.comment) {
            comment = ik.comment;
          }
        }
        if (comment)
          reqNewline = true;
        let str3 = stringify2.stringify(item, itemCtx, () => comment = null);
        reqNewline || (reqNewline = lines.length > linesAtValue || str3.includes("\n"));
        if (i < items.length - 1) {
          str3 += ",";
        } else if (ctx.options.trailingComma) {
          if (ctx.options.lineWidth > 0) {
            reqNewline || (reqNewline = lines.reduce((sum, line) => sum + line.length + 2, 2) + (str3.length + 2) > ctx.options.lineWidth);
          }
          if (reqNewline) {
            str3 += ",";
          }
        }
        if (comment)
          str3 += stringifyComment.lineComment(str3, itemIndent, commentString(comment));
        lines.push(str3);
        linesAtValue = lines.length;
      }
      const { start, end } = flowChars;
      if (lines.length === 0) {
        return start + end;
      } else {
        if (!reqNewline) {
          const len = lines.reduce((sum, line) => sum + line.length + 2, 2);
          reqNewline = ctx.options.lineWidth > 0 && len > ctx.options.lineWidth;
        }
        if (reqNewline) {
          let str3 = start;
          for (const line of lines)
            str3 += line ? `
${indentStep}${indent}${line}` : "\n";
          return `${str3}
${indent}${end}`;
        } else {
          return `${start}${fcPadding}${lines.join(" ")}${fcPadding}${end}`;
        }
      }
    }
    function addCommentBefore({ indent, options: { commentString } }, lines, comment, chompKeep) {
      if (comment && chompKeep)
        comment = comment.replace(/^\n+/, "");
      if (comment) {
        const ic = stringifyComment.indentComment(commentString(comment), indent);
        lines.push(ic.trimStart());
      }
    }
    exports.stringifyCollection = stringifyCollection;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/nodes/YAMLMap.js
var require_YAMLMap = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/nodes/YAMLMap.js"(exports) {
    "use strict";
    var stringifyCollection = require_stringifyCollection();
    var addPairToJSMap = require_addPairToJSMap();
    var Collection = require_Collection();
    var identity = require_identity();
    var Pair = require_Pair();
    var Scalar = require_Scalar();
    function findPair(items, key) {
      const k = identity.isScalar(key) ? key.value : key;
      for (const it of items) {
        if (identity.isPair(it)) {
          if (it.key === key || it.key === k)
            return it;
          if (identity.isScalar(it.key) && it.key.value === k)
            return it;
        }
      }
      return void 0;
    }
    var YAMLMap = class extends Collection.Collection {
      static get tagName() {
        return "tag:yaml.org,2002:map";
      }
      constructor(schema) {
        super(identity.MAP, schema);
        this.items = [];
      }
      /**
       * A generic collection parsing method that can be extended
       * to other node classes that inherit from YAMLMap
       */
      static from(schema, obj, ctx) {
        const { keepUndefined, replacer } = ctx;
        const map2 = new this(schema);
        const add = (key, value) => {
          if (typeof replacer === "function")
            value = replacer.call(obj, key, value);
          else if (Array.isArray(replacer) && !replacer.includes(key))
            return;
          if (value !== void 0 || keepUndefined)
            map2.items.push(Pair.createPair(key, value, ctx));
        };
        if (obj instanceof Map) {
          for (const [key, value] of obj)
            add(key, value);
        } else if (obj && typeof obj === "object") {
          for (const key of Object.keys(obj))
            add(key, obj[key]);
        }
        if (typeof schema.sortMapEntries === "function") {
          map2.items.sort(schema.sortMapEntries);
        }
        return map2;
      }
      /**
       * Adds a value to the collection.
       *
       * @param overwrite - If not set `true`, using a key that is already in the
       *   collection will throw. Otherwise, overwrites the previous value.
       */
      add(pair, overwrite) {
        let _pair;
        if (identity.isPair(pair))
          _pair = pair;
        else if (!pair || typeof pair !== "object" || !("key" in pair)) {
          _pair = new Pair.Pair(pair, pair?.value);
        } else
          _pair = new Pair.Pair(pair.key, pair.value);
        const prev = findPair(this.items, _pair.key);
        const sortEntries = this.schema?.sortMapEntries;
        if (prev) {
          if (!overwrite)
            throw new Error(`Key ${_pair.key} already set`);
          if (identity.isScalar(prev.value) && Scalar.isScalarValue(_pair.value))
            prev.value.value = _pair.value;
          else
            prev.value = _pair.value;
        } else if (sortEntries) {
          const i = this.items.findIndex((item) => sortEntries(_pair, item) < 0);
          if (i === -1)
            this.items.push(_pair);
          else
            this.items.splice(i, 0, _pair);
        } else {
          this.items.push(_pair);
        }
      }
      delete(key) {
        const it = findPair(this.items, key);
        if (!it)
          return false;
        const del = this.items.splice(this.items.indexOf(it), 1);
        return del.length > 0;
      }
      get(key, keepScalar) {
        const it = findPair(this.items, key);
        const node = it?.value;
        return (!keepScalar && identity.isScalar(node) ? node.value : node) ?? void 0;
      }
      has(key) {
        return !!findPair(this.items, key);
      }
      set(key, value) {
        this.add(new Pair.Pair(key, value), true);
      }
      /**
       * @param ctx - Conversion context, originally set in Document#toJS()
       * @param {Class} Type - If set, forces the returned collection type
       * @returns Instance of Type, Map, or Object
       */
      toJSON(_, ctx, Type) {
        const map2 = Type ? new Type() : ctx?.mapAsMap ? /* @__PURE__ */ new Map() : {};
        if (ctx?.onCreate)
          ctx.onCreate(map2);
        for (const item of this.items)
          addPairToJSMap.addPairToJSMap(ctx, map2, item);
        return map2;
      }
      toString(ctx, onComment, onChompKeep) {
        if (!ctx)
          return JSON.stringify(this);
        for (const item of this.items) {
          if (!identity.isPair(item))
            throw new Error(`Map items must all be pairs; found ${JSON.stringify(item)} instead`);
        }
        if (!ctx.allNullValues && this.hasAllNullValues(false))
          ctx = Object.assign({}, ctx, { allNullValues: true });
        return stringifyCollection.stringifyCollection(this, ctx, {
          blockItemPrefix: "",
          flowChars: { start: "{", end: "}" },
          itemIndent: ctx.indent || "",
          onChompKeep,
          onComment
        });
      }
    };
    exports.YAMLMap = YAMLMap;
    exports.findPair = findPair;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/common/map.js
var require_map = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/common/map.js"(exports) {
    "use strict";
    var identity = require_identity();
    var YAMLMap = require_YAMLMap();
    var map2 = {
      collection: "map",
      default: true,
      nodeClass: YAMLMap.YAMLMap,
      tag: "tag:yaml.org,2002:map",
      resolve(map3, onError) {
        if (!identity.isMap(map3))
          onError("Expected a mapping for this tag");
        return map3;
      },
      createNode: (schema, obj, ctx) => YAMLMap.YAMLMap.from(schema, obj, ctx)
    };
    exports.map = map2;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/nodes/YAMLSeq.js
var require_YAMLSeq = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/nodes/YAMLSeq.js"(exports) {
    "use strict";
    var createNode = require_createNode();
    var stringifyCollection = require_stringifyCollection();
    var Collection = require_Collection();
    var identity = require_identity();
    var Scalar = require_Scalar();
    var toJS = require_toJS();
    var YAMLSeq = class extends Collection.Collection {
      static get tagName() {
        return "tag:yaml.org,2002:seq";
      }
      constructor(schema) {
        super(identity.SEQ, schema);
        this.items = [];
      }
      add(value) {
        this.items.push(value);
      }
      /**
       * Removes a value from the collection.
       *
       * `key` must contain a representation of an integer for this to succeed.
       * It may be wrapped in a `Scalar`.
       *
       * @returns `true` if the item was found and removed.
       */
      delete(key) {
        const idx = asItemIndex(key);
        if (typeof idx !== "number")
          return false;
        const del = this.items.splice(idx, 1);
        return del.length > 0;
      }
      get(key, keepScalar) {
        const idx = asItemIndex(key);
        if (typeof idx !== "number")
          return void 0;
        const it = this.items[idx];
        return !keepScalar && identity.isScalar(it) ? it.value : it;
      }
      /**
       * Checks if the collection includes a value with the key `key`.
       *
       * `key` must contain a representation of an integer for this to succeed.
       * It may be wrapped in a `Scalar`.
       */
      has(key) {
        const idx = asItemIndex(key);
        return typeof idx === "number" && idx < this.items.length;
      }
      /**
       * Sets a value in this collection. For `!!set`, `value` needs to be a
       * boolean to add/remove the item from the set.
       *
       * If `key` does not contain a representation of an integer, this will throw.
       * It may be wrapped in a `Scalar`.
       */
      set(key, value) {
        const idx = asItemIndex(key);
        if (typeof idx !== "number")
          throw new Error(`Expected a valid index, not ${key}.`);
        const prev = this.items[idx];
        if (identity.isScalar(prev) && Scalar.isScalarValue(value))
          prev.value = value;
        else
          this.items[idx] = value;
      }
      toJSON(_, ctx) {
        const seq = [];
        if (ctx?.onCreate)
          ctx.onCreate(seq);
        let i = 0;
        for (const item of this.items)
          seq.push(toJS.toJS(item, String(i++), ctx));
        return seq;
      }
      toString(ctx, onComment, onChompKeep) {
        if (!ctx)
          return JSON.stringify(this);
        return stringifyCollection.stringifyCollection(this, ctx, {
          blockItemPrefix: "- ",
          flowChars: { start: "[", end: "]" },
          itemIndent: (ctx.indent || "") + "  ",
          onChompKeep,
          onComment
        });
      }
      static from(schema, obj, ctx) {
        const { replacer } = ctx;
        const seq = new this(schema);
        if (obj && Symbol.iterator in Object(obj)) {
          let i = 0;
          for (let it of obj) {
            if (typeof replacer === "function") {
              const key = obj instanceof Set ? it : String(i++);
              it = replacer.call(obj, key, it);
            }
            seq.items.push(createNode.createNode(it, void 0, ctx));
          }
        }
        return seq;
      }
    };
    function asItemIndex(key) {
      let idx = identity.isScalar(key) ? key.value : key;
      if (idx && typeof idx === "string")
        idx = Number(idx);
      return typeof idx === "number" && Number.isInteger(idx) && idx >= 0 ? idx : null;
    }
    exports.YAMLSeq = YAMLSeq;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/common/seq.js
var require_seq = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/common/seq.js"(exports) {
    "use strict";
    var identity = require_identity();
    var YAMLSeq = require_YAMLSeq();
    var seq = {
      collection: "seq",
      default: true,
      nodeClass: YAMLSeq.YAMLSeq,
      tag: "tag:yaml.org,2002:seq",
      resolve(seq2, onError) {
        if (!identity.isSeq(seq2))
          onError("Expected a sequence for this tag");
        return seq2;
      },
      createNode: (schema, obj, ctx) => YAMLSeq.YAMLSeq.from(schema, obj, ctx)
    };
    exports.seq = seq;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/common/string.js
var require_string = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/common/string.js"(exports) {
    "use strict";
    var stringifyString = require_stringifyString();
    var string = {
      identify: (value) => typeof value === "string",
      default: true,
      tag: "tag:yaml.org,2002:str",
      resolve: (str3) => str3,
      stringify(item, ctx, onComment, onChompKeep) {
        ctx = Object.assign({ actualString: true }, ctx);
        return stringifyString.stringifyString(item, ctx, onComment, onChompKeep);
      }
    };
    exports.string = string;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/common/null.js
var require_null = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/common/null.js"(exports) {
    "use strict";
    var Scalar = require_Scalar();
    var nullTag = {
      identify: (value) => value == null,
      createNode: () => new Scalar.Scalar(null),
      default: true,
      tag: "tag:yaml.org,2002:null",
      test: /^(?:~|[Nn]ull|NULL)?$/,
      resolve: () => new Scalar.Scalar(null),
      stringify: ({ source }, ctx) => typeof source === "string" && nullTag.test.test(source) ? source : ctx.options.nullStr
    };
    exports.nullTag = nullTag;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/core/bool.js
var require_bool = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/core/bool.js"(exports) {
    "use strict";
    var Scalar = require_Scalar();
    var boolTag = {
      identify: (value) => typeof value === "boolean",
      default: true,
      tag: "tag:yaml.org,2002:bool",
      test: /^(?:[Tt]rue|TRUE|[Ff]alse|FALSE)$/,
      resolve: (str3) => new Scalar.Scalar(str3[0] === "t" || str3[0] === "T"),
      stringify({ source, value }, ctx) {
        if (source && boolTag.test.test(source)) {
          const sv = source[0] === "t" || source[0] === "T";
          if (value === sv)
            return source;
        }
        return value ? ctx.options.trueStr : ctx.options.falseStr;
      }
    };
    exports.boolTag = boolTag;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/stringify/stringifyNumber.js
var require_stringifyNumber = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/stringify/stringifyNumber.js"(exports) {
    "use strict";
    function stringifyNumber({ format, minFractionDigits, tag, value }) {
      if (typeof value === "bigint")
        return String(value);
      const num2 = typeof value === "number" ? value : Number(value);
      if (!isFinite(num2))
        return isNaN(num2) ? ".nan" : num2 < 0 ? "-.inf" : ".inf";
      let n = Object.is(value, -0) ? "-0" : JSON.stringify(value);
      if (!format && minFractionDigits && (!tag || tag === "tag:yaml.org,2002:float") && /^-?\d/.test(n) && !n.includes("e")) {
        let i = n.indexOf(".");
        if (i < 0) {
          i = n.length;
          n += ".";
        }
        let d = minFractionDigits - (n.length - i - 1);
        while (d-- > 0)
          n += "0";
      }
      return n;
    }
    exports.stringifyNumber = stringifyNumber;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/core/float.js
var require_float = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/core/float.js"(exports) {
    "use strict";
    var Scalar = require_Scalar();
    var stringifyNumber = require_stringifyNumber();
    var floatNaN = {
      identify: (value) => typeof value === "number",
      default: true,
      tag: "tag:yaml.org,2002:float",
      test: /^(?:[-+]?\.(?:inf|Inf|INF)|\.nan|\.NaN|\.NAN)$/,
      resolve: (str3) => str3.slice(-3).toLowerCase() === "nan" ? NaN : str3[0] === "-" ? Number.NEGATIVE_INFINITY : Number.POSITIVE_INFINITY,
      stringify: stringifyNumber.stringifyNumber
    };
    var floatExp = {
      identify: (value) => typeof value === "number",
      default: true,
      tag: "tag:yaml.org,2002:float",
      format: "EXP",
      test: /^[-+]?(?:\.[0-9]+|[0-9]+(?:\.[0-9]*)?)[eE][-+]?[0-9]+$/,
      resolve: (str3) => parseFloat(str3),
      stringify(node) {
        const num2 = Number(node.value);
        return isFinite(num2) ? num2.toExponential() : stringifyNumber.stringifyNumber(node);
      }
    };
    var float = {
      identify: (value) => typeof value === "number",
      default: true,
      tag: "tag:yaml.org,2002:float",
      test: /^[-+]?(?:\.[0-9]+|[0-9]+\.[0-9]*)$/,
      resolve(str3) {
        const node = new Scalar.Scalar(parseFloat(str3));
        const dot = str3.indexOf(".");
        if (dot !== -1 && str3[str3.length - 1] === "0")
          node.minFractionDigits = str3.length - dot - 1;
        return node;
      },
      stringify: stringifyNumber.stringifyNumber
    };
    exports.float = float;
    exports.floatExp = floatExp;
    exports.floatNaN = floatNaN;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/core/int.js
var require_int = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/core/int.js"(exports) {
    "use strict";
    var stringifyNumber = require_stringifyNumber();
    var intIdentify = (value) => typeof value === "bigint" || Number.isInteger(value);
    var intResolve = (str3, offset, radix, { intAsBigInt }) => intAsBigInt ? BigInt(str3) : parseInt(str3.substring(offset), radix);
    function intStringify(node, radix, prefix) {
      const { value } = node;
      if (intIdentify(value) && value >= 0)
        return prefix + value.toString(radix);
      return stringifyNumber.stringifyNumber(node);
    }
    var intOct = {
      identify: (value) => intIdentify(value) && value >= 0,
      default: true,
      tag: "tag:yaml.org,2002:int",
      format: "OCT",
      test: /^0o[0-7]+$/,
      resolve: (str3, _onError, opt) => intResolve(str3, 2, 8, opt),
      stringify: (node) => intStringify(node, 8, "0o")
    };
    var int = {
      identify: intIdentify,
      default: true,
      tag: "tag:yaml.org,2002:int",
      test: /^[-+]?[0-9]+$/,
      resolve: (str3, _onError, opt) => intResolve(str3, 0, 10, opt),
      stringify: stringifyNumber.stringifyNumber
    };
    var intHex = {
      identify: (value) => intIdentify(value) && value >= 0,
      default: true,
      tag: "tag:yaml.org,2002:int",
      format: "HEX",
      test: /^0x[0-9a-fA-F]+$/,
      resolve: (str3, _onError, opt) => intResolve(str3, 2, 16, opt),
      stringify: (node) => intStringify(node, 16, "0x")
    };
    exports.int = int;
    exports.intHex = intHex;
    exports.intOct = intOct;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/core/schema.js
var require_schema = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/core/schema.js"(exports) {
    "use strict";
    var map2 = require_map();
    var _null = require_null();
    var seq = require_seq();
    var string = require_string();
    var bool = require_bool();
    var float = require_float();
    var int = require_int();
    var schema = [
      map2.map,
      seq.seq,
      string.string,
      _null.nullTag,
      bool.boolTag,
      int.intOct,
      int.int,
      int.intHex,
      float.floatNaN,
      float.floatExp,
      float.float
    ];
    exports.schema = schema;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/json/schema.js
var require_schema2 = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/json/schema.js"(exports) {
    "use strict";
    var Scalar = require_Scalar();
    var map2 = require_map();
    var seq = require_seq();
    function intIdentify(value) {
      return typeof value === "bigint" || Number.isInteger(value);
    }
    var stringifyJSON = ({ value }) => JSON.stringify(value);
    var jsonScalars = [
      {
        identify: (value) => typeof value === "string",
        default: true,
        tag: "tag:yaml.org,2002:str",
        resolve: (str3) => str3,
        stringify: stringifyJSON
      },
      {
        identify: (value) => value == null,
        createNode: () => new Scalar.Scalar(null),
        default: true,
        tag: "tag:yaml.org,2002:null",
        test: /^null$/,
        resolve: () => null,
        stringify: stringifyJSON
      },
      {
        identify: (value) => typeof value === "boolean",
        default: true,
        tag: "tag:yaml.org,2002:bool",
        test: /^true$|^false$/,
        resolve: (str3) => str3 === "true",
        stringify: stringifyJSON
      },
      {
        identify: intIdentify,
        default: true,
        tag: "tag:yaml.org,2002:int",
        test: /^-?(?:0|[1-9][0-9]*)$/,
        resolve: (str3, _onError, { intAsBigInt }) => intAsBigInt ? BigInt(str3) : parseInt(str3, 10),
        stringify: ({ value }) => intIdentify(value) ? value.toString() : JSON.stringify(value)
      },
      {
        identify: (value) => typeof value === "number",
        default: true,
        tag: "tag:yaml.org,2002:float",
        test: /^-?(?:0|[1-9][0-9]*)(?:\.[0-9]*)?(?:[eE][-+]?[0-9]+)?$/,
        resolve: (str3) => parseFloat(str3),
        stringify: stringifyJSON
      }
    ];
    var jsonError = {
      default: true,
      tag: "",
      test: /^/,
      resolve(str3, onError) {
        onError(`Unresolved plain scalar ${JSON.stringify(str3)}`);
        return str3;
      }
    };
    var schema = [map2.map, seq.seq].concat(jsonScalars, jsonError);
    exports.schema = schema;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/yaml-1.1/binary.js
var require_binary = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/yaml-1.1/binary.js"(exports) {
    "use strict";
    var node_buffer = __require("buffer");
    var Scalar = require_Scalar();
    var stringifyString = require_stringifyString();
    var binary = {
      identify: (value) => value instanceof Uint8Array,
      // Buffer inherits from Uint8Array
      default: false,
      tag: "tag:yaml.org,2002:binary",
      /**
       * Returns a Buffer in node and an Uint8Array in browsers
       *
       * To use the resulting buffer as an image, you'll want to do something like:
       *
       *   const blob = new Blob([buffer], { type: 'image/jpeg' })
       *   document.querySelector('#photo').src = URL.createObjectURL(blob)
       */
      resolve(src, onError) {
        if (typeof node_buffer.Buffer === "function") {
          return node_buffer.Buffer.from(src, "base64");
        } else if (typeof atob === "function") {
          const str3 = atob(src.replace(/[\n\r]/g, ""));
          const buffer = new Uint8Array(str3.length);
          for (let i = 0; i < str3.length; ++i)
            buffer[i] = str3.charCodeAt(i);
          return buffer;
        } else {
          onError("This environment does not support reading binary tags; either Buffer or atob is required");
          return src;
        }
      },
      stringify({ comment, type, value }, ctx, onComment, onChompKeep) {
        if (!value)
          return "";
        const buf = value;
        let str3;
        if (typeof node_buffer.Buffer === "function") {
          str3 = buf instanceof node_buffer.Buffer ? buf.toString("base64") : node_buffer.Buffer.from(buf.buffer).toString("base64");
        } else if (typeof btoa === "function") {
          let s = "";
          for (let i = 0; i < buf.length; ++i)
            s += String.fromCharCode(buf[i]);
          str3 = btoa(s);
        } else {
          throw new Error("This environment does not support writing binary tags; either Buffer or btoa is required");
        }
        type ?? (type = Scalar.Scalar.BLOCK_LITERAL);
        if (type !== Scalar.Scalar.QUOTE_DOUBLE) {
          const lineWidth = Math.max(ctx.options.lineWidth - ctx.indent.length, ctx.options.minContentWidth);
          const n = Math.ceil(str3.length / lineWidth);
          const lines = new Array(n);
          for (let i = 0, o = 0; i < n; ++i, o += lineWidth) {
            lines[i] = str3.substr(o, lineWidth);
          }
          str3 = lines.join(type === Scalar.Scalar.BLOCK_LITERAL ? "\n" : " ");
        }
        return stringifyString.stringifyString({ comment, type, value: str3 }, ctx, onComment, onChompKeep);
      }
    };
    exports.binary = binary;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/yaml-1.1/pairs.js
var require_pairs = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/yaml-1.1/pairs.js"(exports) {
    "use strict";
    var identity = require_identity();
    var Pair = require_Pair();
    var Scalar = require_Scalar();
    var YAMLSeq = require_YAMLSeq();
    function resolvePairs(seq, onError) {
      if (identity.isSeq(seq)) {
        for (let i = 0; i < seq.items.length; ++i) {
          let item = seq.items[i];
          if (identity.isPair(item))
            continue;
          else if (identity.isMap(item)) {
            if (item.items.length > 1)
              onError("Each pair must have its own sequence indicator");
            const pair = item.items[0] || new Pair.Pair(new Scalar.Scalar(null));
            if (item.commentBefore)
              pair.key.commentBefore = pair.key.commentBefore ? `${item.commentBefore}
${pair.key.commentBefore}` : item.commentBefore;
            if (item.comment) {
              const cn = pair.value ?? pair.key;
              cn.comment = cn.comment ? `${item.comment}
${cn.comment}` : item.comment;
            }
            item = pair;
          }
          seq.items[i] = identity.isPair(item) ? item : new Pair.Pair(item);
        }
      } else
        onError("Expected a sequence for this tag");
      return seq;
    }
    function createPairs(schema, iterable, ctx) {
      const { replacer } = ctx;
      const pairs2 = new YAMLSeq.YAMLSeq(schema);
      pairs2.tag = "tag:yaml.org,2002:pairs";
      let i = 0;
      if (iterable && Symbol.iterator in Object(iterable))
        for (let it of iterable) {
          if (typeof replacer === "function")
            it = replacer.call(iterable, String(i++), it);
          let key, value;
          if (Array.isArray(it)) {
            if (it.length === 2) {
              key = it[0];
              value = it[1];
            } else
              throw new TypeError(`Expected [key, value] tuple: ${it}`);
          } else if (it && it instanceof Object) {
            const keys = Object.keys(it);
            if (keys.length === 1) {
              key = keys[0];
              value = it[key];
            } else {
              throw new TypeError(`Expected tuple with one key, not ${keys.length} keys`);
            }
          } else {
            key = it;
          }
          pairs2.items.push(Pair.createPair(key, value, ctx));
        }
      return pairs2;
    }
    var pairs = {
      collection: "seq",
      default: false,
      tag: "tag:yaml.org,2002:pairs",
      resolve: resolvePairs,
      createNode: createPairs
    };
    exports.createPairs = createPairs;
    exports.pairs = pairs;
    exports.resolvePairs = resolvePairs;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/yaml-1.1/omap.js
var require_omap = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/yaml-1.1/omap.js"(exports) {
    "use strict";
    var identity = require_identity();
    var toJS = require_toJS();
    var YAMLMap = require_YAMLMap();
    var YAMLSeq = require_YAMLSeq();
    var pairs = require_pairs();
    var YAMLOMap = class _YAMLOMap extends YAMLSeq.YAMLSeq {
      constructor() {
        super();
        this.add = YAMLMap.YAMLMap.prototype.add.bind(this);
        this.delete = YAMLMap.YAMLMap.prototype.delete.bind(this);
        this.get = YAMLMap.YAMLMap.prototype.get.bind(this);
        this.has = YAMLMap.YAMLMap.prototype.has.bind(this);
        this.set = YAMLMap.YAMLMap.prototype.set.bind(this);
        this.tag = _YAMLOMap.tag;
      }
      /**
       * If `ctx` is given, the return type is actually `Map<unknown, unknown>`,
       * but TypeScript won't allow widening the signature of a child method.
       */
      toJSON(_, ctx) {
        if (!ctx)
          return super.toJSON(_);
        const map2 = /* @__PURE__ */ new Map();
        if (ctx?.onCreate)
          ctx.onCreate(map2);
        for (const pair of this.items) {
          let key, value;
          if (identity.isPair(pair)) {
            key = toJS.toJS(pair.key, "", ctx);
            value = toJS.toJS(pair.value, key, ctx);
          } else {
            key = toJS.toJS(pair, "", ctx);
          }
          if (map2.has(key))
            throw new Error("Ordered maps must not include duplicate keys");
          map2.set(key, value);
        }
        return map2;
      }
      static from(schema, iterable, ctx) {
        const pairs$1 = pairs.createPairs(schema, iterable, ctx);
        const omap2 = new this();
        omap2.items = pairs$1.items;
        return omap2;
      }
    };
    YAMLOMap.tag = "tag:yaml.org,2002:omap";
    var omap = {
      collection: "seq",
      identify: (value) => value instanceof Map,
      nodeClass: YAMLOMap,
      default: false,
      tag: "tag:yaml.org,2002:omap",
      resolve(seq, onError) {
        const pairs$1 = pairs.resolvePairs(seq, onError);
        const seenKeys = [];
        for (const { key } of pairs$1.items) {
          if (identity.isScalar(key)) {
            if (seenKeys.includes(key.value)) {
              onError(`Ordered maps must not include duplicate keys: ${key.value}`);
            } else {
              seenKeys.push(key.value);
            }
          }
        }
        return Object.assign(new YAMLOMap(), pairs$1);
      },
      createNode: (schema, iterable, ctx) => YAMLOMap.from(schema, iterable, ctx)
    };
    exports.YAMLOMap = YAMLOMap;
    exports.omap = omap;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/yaml-1.1/bool.js
var require_bool2 = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/yaml-1.1/bool.js"(exports) {
    "use strict";
    var Scalar = require_Scalar();
    function boolStringify({ value, source }, ctx) {
      const boolObj = value ? trueTag : falseTag;
      if (source && boolObj.test.test(source))
        return source;
      return value ? ctx.options.trueStr : ctx.options.falseStr;
    }
    var trueTag = {
      identify: (value) => value === true,
      default: true,
      tag: "tag:yaml.org,2002:bool",
      test: /^(?:Y|y|[Yy]es|YES|[Tt]rue|TRUE|[Oo]n|ON)$/,
      resolve: () => new Scalar.Scalar(true),
      stringify: boolStringify
    };
    var falseTag = {
      identify: (value) => value === false,
      default: true,
      tag: "tag:yaml.org,2002:bool",
      test: /^(?:N|n|[Nn]o|NO|[Ff]alse|FALSE|[Oo]ff|OFF)$/,
      resolve: () => new Scalar.Scalar(false),
      stringify: boolStringify
    };
    exports.falseTag = falseTag;
    exports.trueTag = trueTag;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/yaml-1.1/float.js
var require_float2 = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/yaml-1.1/float.js"(exports) {
    "use strict";
    var Scalar = require_Scalar();
    var stringifyNumber = require_stringifyNumber();
    var floatNaN = {
      identify: (value) => typeof value === "number",
      default: true,
      tag: "tag:yaml.org,2002:float",
      test: /^(?:[-+]?\.(?:inf|Inf|INF)|\.nan|\.NaN|\.NAN)$/,
      resolve: (str3) => str3.slice(-3).toLowerCase() === "nan" ? NaN : str3[0] === "-" ? Number.NEGATIVE_INFINITY : Number.POSITIVE_INFINITY,
      stringify: stringifyNumber.stringifyNumber
    };
    var floatExp = {
      identify: (value) => typeof value === "number",
      default: true,
      tag: "tag:yaml.org,2002:float",
      format: "EXP",
      test: /^[-+]?(?:[0-9][0-9_]*)?(?:\.[0-9_]*)?[eE][-+]?[0-9]+$/,
      resolve: (str3) => parseFloat(str3.replace(/_/g, "")),
      stringify(node) {
        const num2 = Number(node.value);
        return isFinite(num2) ? num2.toExponential() : stringifyNumber.stringifyNumber(node);
      }
    };
    var float = {
      identify: (value) => typeof value === "number",
      default: true,
      tag: "tag:yaml.org,2002:float",
      test: /^[-+]?(?:[0-9][0-9_]*)?\.[0-9_]*$/,
      resolve(str3) {
        const node = new Scalar.Scalar(parseFloat(str3.replace(/_/g, "")));
        const dot = str3.indexOf(".");
        if (dot !== -1) {
          const f = str3.substring(dot + 1).replace(/_/g, "");
          if (f[f.length - 1] === "0")
            node.minFractionDigits = f.length;
        }
        return node;
      },
      stringify: stringifyNumber.stringifyNumber
    };
    exports.float = float;
    exports.floatExp = floatExp;
    exports.floatNaN = floatNaN;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/yaml-1.1/int.js
var require_int2 = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/yaml-1.1/int.js"(exports) {
    "use strict";
    var stringifyNumber = require_stringifyNumber();
    var intIdentify = (value) => typeof value === "bigint" || Number.isInteger(value);
    function intResolve(str3, offset, radix, { intAsBigInt }) {
      const sign = str3[0];
      if (sign === "-" || sign === "+")
        offset += 1;
      str3 = str3.substring(offset).replace(/_/g, "");
      if (intAsBigInt) {
        switch (radix) {
          case 2:
            str3 = `0b${str3}`;
            break;
          case 8:
            str3 = `0o${str3}`;
            break;
          case 16:
            str3 = `0x${str3}`;
            break;
        }
        const n2 = BigInt(str3);
        return sign === "-" ? BigInt(-1) * n2 : n2;
      }
      const n = parseInt(str3, radix);
      return sign === "-" ? -1 * n : n;
    }
    function intStringify(node, radix, prefix) {
      const { value } = node;
      if (intIdentify(value)) {
        const str3 = value.toString(radix);
        return value < 0 ? "-" + prefix + str3.substr(1) : prefix + str3;
      }
      return stringifyNumber.stringifyNumber(node);
    }
    var intBin = {
      identify: intIdentify,
      default: true,
      tag: "tag:yaml.org,2002:int",
      format: "BIN",
      test: /^[-+]?0b[0-1_]+$/,
      resolve: (str3, _onError, opt) => intResolve(str3, 2, 2, opt),
      stringify: (node) => intStringify(node, 2, "0b")
    };
    var intOct = {
      identify: intIdentify,
      default: true,
      tag: "tag:yaml.org,2002:int",
      format: "OCT",
      test: /^[-+]?0[0-7_]+$/,
      resolve: (str3, _onError, opt) => intResolve(str3, 1, 8, opt),
      stringify: (node) => intStringify(node, 8, "0")
    };
    var int = {
      identify: intIdentify,
      default: true,
      tag: "tag:yaml.org,2002:int",
      test: /^[-+]?[0-9][0-9_]*$/,
      resolve: (str3, _onError, opt) => intResolve(str3, 0, 10, opt),
      stringify: stringifyNumber.stringifyNumber
    };
    var intHex = {
      identify: intIdentify,
      default: true,
      tag: "tag:yaml.org,2002:int",
      format: "HEX",
      test: /^[-+]?0x[0-9a-fA-F_]+$/,
      resolve: (str3, _onError, opt) => intResolve(str3, 2, 16, opt),
      stringify: (node) => intStringify(node, 16, "0x")
    };
    exports.int = int;
    exports.intBin = intBin;
    exports.intHex = intHex;
    exports.intOct = intOct;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/yaml-1.1/set.js
var require_set = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/yaml-1.1/set.js"(exports) {
    "use strict";
    var identity = require_identity();
    var Pair = require_Pair();
    var YAMLMap = require_YAMLMap();
    var YAMLSet = class _YAMLSet extends YAMLMap.YAMLMap {
      constructor(schema) {
        super(schema);
        this.tag = _YAMLSet.tag;
      }
      add(key) {
        let pair;
        if (identity.isPair(key))
          pair = key;
        else if (key && typeof key === "object" && "key" in key && "value" in key && key.value === null)
          pair = new Pair.Pair(key.key, null);
        else
          pair = new Pair.Pair(key, null);
        const prev = YAMLMap.findPair(this.items, pair.key);
        if (!prev)
          this.items.push(pair);
      }
      /**
       * If `keepPair` is `true`, returns the Pair matching `key`.
       * Otherwise, returns the value of that Pair's key.
       */
      get(key, keepPair) {
        const pair = YAMLMap.findPair(this.items, key);
        return !keepPair && identity.isPair(pair) ? identity.isScalar(pair.key) ? pair.key.value : pair.key : pair;
      }
      set(key, value) {
        if (typeof value !== "boolean")
          throw new Error(`Expected boolean value for set(key, value) in a YAML set, not ${typeof value}`);
        const prev = YAMLMap.findPair(this.items, key);
        if (prev && !value) {
          this.items.splice(this.items.indexOf(prev), 1);
        } else if (!prev && value) {
          this.items.push(new Pair.Pair(key));
        }
      }
      toJSON(_, ctx) {
        return super.toJSON(_, ctx, Set);
      }
      toString(ctx, onComment, onChompKeep) {
        if (!ctx)
          return JSON.stringify(this);
        if (this.hasAllNullValues(true))
          return super.toString(Object.assign({}, ctx, { allNullValues: true }), onComment, onChompKeep);
        else
          throw new Error("Set items must all have null values");
      }
      static from(schema, iterable, ctx) {
        const { replacer } = ctx;
        const set2 = new this(schema);
        if (iterable && Symbol.iterator in Object(iterable))
          for (let value of iterable) {
            if (typeof replacer === "function")
              value = replacer.call(iterable, value, value);
            set2.items.push(Pair.createPair(value, null, ctx));
          }
        return set2;
      }
    };
    YAMLSet.tag = "tag:yaml.org,2002:set";
    var set = {
      collection: "map",
      identify: (value) => value instanceof Set,
      nodeClass: YAMLSet,
      default: false,
      tag: "tag:yaml.org,2002:set",
      createNode: (schema, iterable, ctx) => YAMLSet.from(schema, iterable, ctx),
      resolve(map2, onError) {
        if (identity.isMap(map2)) {
          if (map2.hasAllNullValues(true))
            return Object.assign(new YAMLSet(), map2);
          else
            onError("Set items must all have null values");
        } else
          onError("Expected a mapping for this tag");
        return map2;
      }
    };
    exports.YAMLSet = YAMLSet;
    exports.set = set;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/yaml-1.1/timestamp.js
var require_timestamp = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/yaml-1.1/timestamp.js"(exports) {
    "use strict";
    var stringifyNumber = require_stringifyNumber();
    function parseSexagesimal(str3, asBigInt) {
      const sign = str3[0];
      const parts = sign === "-" || sign === "+" ? str3.substring(1) : str3;
      const num2 = (n) => asBigInt ? BigInt(n) : Number(n);
      const res = parts.replace(/_/g, "").split(":").reduce((res2, p) => res2 * num2(60) + num2(p), num2(0));
      return sign === "-" ? num2(-1) * res : res;
    }
    function stringifySexagesimal(node) {
      let { value } = node;
      let num2 = (n) => n;
      if (typeof value === "bigint")
        num2 = (n) => BigInt(n);
      else if (isNaN(value) || !isFinite(value))
        return stringifyNumber.stringifyNumber(node);
      let sign = "";
      if (value < 0) {
        sign = "-";
        value *= num2(-1);
      }
      const _60 = num2(60);
      const parts = [value % _60];
      if (value < 60) {
        parts.unshift(0);
      } else {
        value = (value - parts[0]) / _60;
        parts.unshift(value % _60);
        if (value >= 60) {
          value = (value - parts[0]) / _60;
          parts.unshift(value);
        }
      }
      return sign + parts.map((n) => String(n).padStart(2, "0")).join(":").replace(/000000\d*$/, "");
    }
    var intTime = {
      identify: (value) => typeof value === "bigint" || Number.isInteger(value),
      default: true,
      tag: "tag:yaml.org,2002:int",
      format: "TIME",
      test: /^[-+]?[0-9][0-9_]*(?::[0-5]?[0-9])+$/,
      resolve: (str3, _onError, { intAsBigInt }) => parseSexagesimal(str3, intAsBigInt),
      stringify: stringifySexagesimal
    };
    var floatTime = {
      identify: (value) => typeof value === "number",
      default: true,
      tag: "tag:yaml.org,2002:float",
      format: "TIME",
      test: /^[-+]?[0-9][0-9_]*(?::[0-5]?[0-9])+\.[0-9_]*$/,
      resolve: (str3) => parseSexagesimal(str3, false),
      stringify: stringifySexagesimal
    };
    var timestamp = {
      identify: (value) => value instanceof Date,
      default: true,
      tag: "tag:yaml.org,2002:timestamp",
      // If the time zone is omitted, the timestamp is assumed to be specified in UTC. The time part
      // may be omitted altogether, resulting in a date format. In such a case, the time part is
      // assumed to be 00:00:00Z (start of day, UTC).
      test: RegExp("^([0-9]{4})-([0-9]{1,2})-([0-9]{1,2})(?:(?:t|T|[ \\t]+)([0-9]{1,2}):([0-9]{1,2}):([0-9]{1,2}(\\.[0-9]+)?)(?:[ \\t]*(Z|[-+][012]?[0-9](?::[0-9]{2})?))?)?$"),
      resolve(str3) {
        const match = str3.match(timestamp.test);
        if (!match)
          throw new Error("!!timestamp expects a date, starting with yyyy-mm-dd");
        const [, year, month, day, hour, minute, second] = match.map(Number);
        const millisec = match[7] ? Number((match[7] + "00").substr(1, 3)) : 0;
        let date = Date.UTC(year, month - 1, day, hour || 0, minute || 0, second || 0, millisec);
        const tz = match[8];
        if (tz && tz !== "Z") {
          let d = parseSexagesimal(tz, false);
          if (Math.abs(d) < 30)
            d *= 60;
          date -= 6e4 * d;
        }
        return new Date(date);
      },
      stringify: ({ value }) => value?.toISOString().replace(/(T00:00:00)?\.000Z$/, "") ?? ""
    };
    exports.floatTime = floatTime;
    exports.intTime = intTime;
    exports.timestamp = timestamp;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/yaml-1.1/schema.js
var require_schema3 = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/yaml-1.1/schema.js"(exports) {
    "use strict";
    var map2 = require_map();
    var _null = require_null();
    var seq = require_seq();
    var string = require_string();
    var binary = require_binary();
    var bool = require_bool2();
    var float = require_float2();
    var int = require_int2();
    var merge = require_merge();
    var omap = require_omap();
    var pairs = require_pairs();
    var set = require_set();
    var timestamp = require_timestamp();
    var schema = [
      map2.map,
      seq.seq,
      string.string,
      _null.nullTag,
      bool.trueTag,
      bool.falseTag,
      int.intBin,
      int.intOct,
      int.int,
      int.intHex,
      float.floatNaN,
      float.floatExp,
      float.float,
      binary.binary,
      merge.merge,
      omap.omap,
      pairs.pairs,
      set.set,
      timestamp.intTime,
      timestamp.floatTime,
      timestamp.timestamp
    ];
    exports.schema = schema;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/tags.js
var require_tags = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/tags.js"(exports) {
    "use strict";
    var map2 = require_map();
    var _null = require_null();
    var seq = require_seq();
    var string = require_string();
    var bool = require_bool();
    var float = require_float();
    var int = require_int();
    var schema = require_schema();
    var schema$1 = require_schema2();
    var binary = require_binary();
    var merge = require_merge();
    var omap = require_omap();
    var pairs = require_pairs();
    var schema$2 = require_schema3();
    var set = require_set();
    var timestamp = require_timestamp();
    var schemas = /* @__PURE__ */ new Map([
      ["core", schema.schema],
      ["failsafe", [map2.map, seq.seq, string.string]],
      ["json", schema$1.schema],
      ["yaml11", schema$2.schema],
      ["yaml-1.1", schema$2.schema]
    ]);
    var tagsByName = {
      binary: binary.binary,
      bool: bool.boolTag,
      float: float.float,
      floatExp: float.floatExp,
      floatNaN: float.floatNaN,
      floatTime: timestamp.floatTime,
      int: int.int,
      intHex: int.intHex,
      intOct: int.intOct,
      intTime: timestamp.intTime,
      map: map2.map,
      merge: merge.merge,
      null: _null.nullTag,
      omap: omap.omap,
      pairs: pairs.pairs,
      seq: seq.seq,
      set: set.set,
      timestamp: timestamp.timestamp
    };
    var coreKnownTags = {
      "tag:yaml.org,2002:binary": binary.binary,
      "tag:yaml.org,2002:merge": merge.merge,
      "tag:yaml.org,2002:omap": omap.omap,
      "tag:yaml.org,2002:pairs": pairs.pairs,
      "tag:yaml.org,2002:set": set.set,
      "tag:yaml.org,2002:timestamp": timestamp.timestamp
    };
    function getTags(customTags, schemaName, addMergeTag) {
      const schemaTags = schemas.get(schemaName);
      if (schemaTags && !customTags) {
        return addMergeTag && !schemaTags.includes(merge.merge) ? schemaTags.concat(merge.merge) : schemaTags.slice();
      }
      let tags = schemaTags;
      if (!tags) {
        if (Array.isArray(customTags))
          tags = [];
        else {
          const keys = Array.from(schemas.keys()).filter((key) => key !== "yaml11").map((key) => JSON.stringify(key)).join(", ");
          throw new Error(`Unknown schema "${schemaName}"; use one of ${keys} or define customTags array`);
        }
      }
      if (Array.isArray(customTags)) {
        for (const tag of customTags)
          tags = tags.concat(tag);
      } else if (typeof customTags === "function") {
        tags = customTags(tags.slice());
      }
      if (addMergeTag)
        tags = tags.concat(merge.merge);
      return tags.reduce((tags2, tag) => {
        const tagObj = typeof tag === "string" ? tagsByName[tag] : tag;
        if (!tagObj) {
          const tagName = JSON.stringify(tag);
          const keys = Object.keys(tagsByName).map((key) => JSON.stringify(key)).join(", ");
          throw new Error(`Unknown custom tag ${tagName}; use one of ${keys}`);
        }
        if (!tags2.includes(tagObj))
          tags2.push(tagObj);
        return tags2;
      }, []);
    }
    exports.coreKnownTags = coreKnownTags;
    exports.getTags = getTags;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/Schema.js
var require_Schema = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/Schema.js"(exports) {
    "use strict";
    var identity = require_identity();
    var map2 = require_map();
    var seq = require_seq();
    var string = require_string();
    var tags = require_tags();
    var sortMapEntriesByKey = (a, b) => a.key < b.key ? -1 : a.key > b.key ? 1 : 0;
    var Schema = class _Schema {
      constructor({ compat, customTags, merge, resolveKnownTags, schema, sortMapEntries, toStringDefaults }) {
        this.compat = Array.isArray(compat) ? tags.getTags(compat, "compat") : compat ? tags.getTags(null, compat) : null;
        this.name = typeof schema === "string" && schema || "core";
        this.knownTags = resolveKnownTags ? tags.coreKnownTags : {};
        this.tags = tags.getTags(customTags, this.name, merge);
        this.toStringOptions = toStringDefaults ?? null;
        Object.defineProperty(this, identity.MAP, { value: map2.map });
        Object.defineProperty(this, identity.SCALAR, { value: string.string });
        Object.defineProperty(this, identity.SEQ, { value: seq.seq });
        this.sortMapEntries = typeof sortMapEntries === "function" ? sortMapEntries : sortMapEntries === true ? sortMapEntriesByKey : null;
      }
      clone() {
        const copy2 = Object.create(_Schema.prototype, Object.getOwnPropertyDescriptors(this));
        copy2.tags = this.tags.slice();
        return copy2;
      }
    };
    exports.Schema = Schema;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/stringify/stringifyDocument.js
var require_stringifyDocument = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/stringify/stringifyDocument.js"(exports) {
    "use strict";
    var identity = require_identity();
    var stringify2 = require_stringify();
    var stringifyComment = require_stringifyComment();
    function stringifyDocument(doc, options) {
      const lines = [];
      let hasDirectives = options.directives === true;
      if (options.directives !== false && doc.directives) {
        const dir = doc.directives.toString(doc);
        if (dir) {
          lines.push(dir);
          hasDirectives = true;
        } else if (doc.directives.docStart)
          hasDirectives = true;
      }
      if (hasDirectives)
        lines.push("---");
      const ctx = stringify2.createStringifyContext(doc, options);
      const { commentString } = ctx.options;
      if (doc.commentBefore) {
        if (lines.length !== 1)
          lines.unshift("");
        const cs = commentString(doc.commentBefore);
        lines.unshift(stringifyComment.indentComment(cs, ""));
      }
      let chompKeep = false;
      let contentComment = null;
      if (doc.contents) {
        if (identity.isNode(doc.contents)) {
          if (doc.contents.spaceBefore && hasDirectives)
            lines.push("");
          if (doc.contents.commentBefore) {
            const cs = commentString(doc.contents.commentBefore);
            lines.push(stringifyComment.indentComment(cs, ""));
          }
          ctx.forceBlockIndent = !!doc.comment;
          contentComment = doc.contents.comment;
        }
        const onChompKeep = contentComment ? void 0 : () => chompKeep = true;
        let body = stringify2.stringify(doc.contents, ctx, () => contentComment = null, onChompKeep);
        if (contentComment)
          body += stringifyComment.lineComment(body, "", commentString(contentComment));
        if ((body[0] === "|" || body[0] === ">") && lines[lines.length - 1] === "---") {
          lines[lines.length - 1] = `--- ${body}`;
        } else
          lines.push(body);
      } else {
        lines.push(stringify2.stringify(doc.contents, ctx));
      }
      if (doc.directives?.docEnd) {
        if (doc.comment) {
          const cs = commentString(doc.comment);
          if (cs.includes("\n")) {
            lines.push("...");
            lines.push(stringifyComment.indentComment(cs, ""));
          } else {
            lines.push(`... ${cs}`);
          }
        } else {
          lines.push("...");
        }
      } else {
        let dc = doc.comment;
        if (dc && chompKeep)
          dc = dc.replace(/^\n+/, "");
        if (dc) {
          if ((!chompKeep || contentComment) && lines[lines.length - 1] !== "")
            lines.push("");
          lines.push(stringifyComment.indentComment(commentString(dc), ""));
        }
      }
      return lines.join("\n") + "\n";
    }
    exports.stringifyDocument = stringifyDocument;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/doc/Document.js
var require_Document = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/doc/Document.js"(exports) {
    "use strict";
    var Alias = require_Alias();
    var Collection = require_Collection();
    var identity = require_identity();
    var Pair = require_Pair();
    var toJS = require_toJS();
    var Schema = require_Schema();
    var stringifyDocument = require_stringifyDocument();
    var anchors = require_anchors();
    var applyReviver = require_applyReviver();
    var createNode = require_createNode();
    var directives = require_directives();
    var Document2 = class _Document {
      constructor(value, replacer, options) {
        this.commentBefore = null;
        this.comment = null;
        this.errors = [];
        this.warnings = [];
        Object.defineProperty(this, identity.NODE_TYPE, { value: identity.DOC });
        let _replacer = null;
        if (typeof replacer === "function" || Array.isArray(replacer)) {
          _replacer = replacer;
        } else if (options === void 0 && replacer) {
          options = replacer;
          replacer = void 0;
        }
        const opt = Object.assign({
          intAsBigInt: false,
          keepSourceTokens: false,
          logLevel: "warn",
          prettyErrors: true,
          strict: true,
          stringKeys: false,
          uniqueKeys: true,
          version: "1.2"
        }, options);
        this.options = opt;
        let { version } = opt;
        if (options?._directives) {
          this.directives = options._directives.atDocument();
          if (this.directives.yaml.explicit)
            version = this.directives.yaml.version;
        } else
          this.directives = new directives.Directives({ version });
        this.setSchema(version, options);
        this.contents = value === void 0 ? null : this.createNode(value, _replacer, options);
      }
      /**
       * Create a deep copy of this Document and its contents.
       *
       * Custom Node values that inherit from `Object` still refer to their original instances.
       */
      clone() {
        const copy2 = Object.create(_Document.prototype, {
          [identity.NODE_TYPE]: { value: identity.DOC }
        });
        copy2.commentBefore = this.commentBefore;
        copy2.comment = this.comment;
        copy2.errors = this.errors.slice();
        copy2.warnings = this.warnings.slice();
        copy2.options = Object.assign({}, this.options);
        if (this.directives)
          copy2.directives = this.directives.clone();
        copy2.schema = this.schema.clone();
        copy2.contents = identity.isNode(this.contents) ? this.contents.clone(copy2.schema) : this.contents;
        if (this.range)
          copy2.range = this.range.slice();
        return copy2;
      }
      /** Adds a value to the document. */
      add(value) {
        if (assertCollection(this.contents))
          this.contents.add(value);
      }
      /** Adds a value to the document. */
      addIn(path, value) {
        if (assertCollection(this.contents))
          this.contents.addIn(path, value);
      }
      /**
       * Create a new `Alias` node, ensuring that the target `node` has the required anchor.
       *
       * If `node` already has an anchor, `name` is ignored.
       * Otherwise, the `node.anchor` value will be set to `name`,
       * or if an anchor with that name is already present in the document,
       * `name` will be used as a prefix for a new unique anchor.
       * If `name` is undefined, the generated anchor will use 'a' as a prefix.
       */
      createAlias(node, name) {
        if (!node.anchor) {
          const prev = anchors.anchorNames(this);
          node.anchor = // eslint-disable-next-line @typescript-eslint/prefer-nullish-coalescing
          !name || prev.has(name) ? anchors.findNewAnchor(name || "a", prev) : name;
        }
        return new Alias.Alias(node.anchor);
      }
      createNode(value, replacer, options) {
        let _replacer = void 0;
        if (typeof replacer === "function") {
          value = replacer.call({ "": value }, "", value);
          _replacer = replacer;
        } else if (Array.isArray(replacer)) {
          const keyToStr = (v) => typeof v === "number" || v instanceof String || v instanceof Number;
          const asStr = replacer.filter(keyToStr).map(String);
          if (asStr.length > 0)
            replacer = replacer.concat(asStr);
          _replacer = replacer;
        } else if (options === void 0 && replacer) {
          options = replacer;
          replacer = void 0;
        }
        const { aliasDuplicateObjects, anchorPrefix, flow, keepUndefined, onTagObj, tag } = options ?? {};
        const { onAnchor, setAnchors, sourceObjects } = anchors.createNodeAnchors(
          this,
          // eslint-disable-next-line @typescript-eslint/prefer-nullish-coalescing
          anchorPrefix || "a"
        );
        const ctx = {
          aliasDuplicateObjects: aliasDuplicateObjects ?? true,
          keepUndefined: keepUndefined ?? false,
          onAnchor,
          onTagObj,
          replacer: _replacer,
          schema: this.schema,
          sourceObjects
        };
        const node = createNode.createNode(value, tag, ctx);
        if (flow && identity.isCollection(node))
          node.flow = true;
        setAnchors();
        return node;
      }
      /**
       * Convert a key and a value into a `Pair` using the current schema,
       * recursively wrapping all values as `Scalar` or `Collection` nodes.
       */
      createPair(key, value, options = {}) {
        const k = this.createNode(key, null, options);
        const v = this.createNode(value, null, options);
        return new Pair.Pair(k, v);
      }
      /**
       * Removes a value from the document.
       * @returns `true` if the item was found and removed.
       */
      delete(key) {
        return assertCollection(this.contents) ? this.contents.delete(key) : false;
      }
      /**
       * Removes a value from the document.
       * @returns `true` if the item was found and removed.
       */
      deleteIn(path) {
        if (Collection.isEmptyPath(path)) {
          if (this.contents == null)
            return false;
          this.contents = null;
          return true;
        }
        return assertCollection(this.contents) ? this.contents.deleteIn(path) : false;
      }
      /**
       * Returns item at `key`, or `undefined` if not found. By default unwraps
       * scalar values from their surrounding node; to disable set `keepScalar` to
       * `true` (collections are always returned intact).
       */
      get(key, keepScalar) {
        return identity.isCollection(this.contents) ? this.contents.get(key, keepScalar) : void 0;
      }
      /**
       * Returns item at `path`, or `undefined` if not found. By default unwraps
       * scalar values from their surrounding node; to disable set `keepScalar` to
       * `true` (collections are always returned intact).
       */
      getIn(path, keepScalar) {
        if (Collection.isEmptyPath(path))
          return !keepScalar && identity.isScalar(this.contents) ? this.contents.value : this.contents;
        return identity.isCollection(this.contents) ? this.contents.getIn(path, keepScalar) : void 0;
      }
      /**
       * Checks if the document includes a value with the key `key`.
       */
      has(key) {
        return identity.isCollection(this.contents) ? this.contents.has(key) : false;
      }
      /**
       * Checks if the document includes a value at `path`.
       */
      hasIn(path) {
        if (Collection.isEmptyPath(path))
          return this.contents !== void 0;
        return identity.isCollection(this.contents) ? this.contents.hasIn(path) : false;
      }
      /**
       * Sets a value in this document. For `!!set`, `value` needs to be a
       * boolean to add/remove the item from the set.
       */
      set(key, value) {
        if (this.contents == null) {
          this.contents = Collection.collectionFromPath(this.schema, [key], value);
        } else if (assertCollection(this.contents)) {
          this.contents.set(key, value);
        }
      }
      /**
       * Sets a value in this document. For `!!set`, `value` needs to be a
       * boolean to add/remove the item from the set.
       */
      setIn(path, value) {
        if (Collection.isEmptyPath(path)) {
          this.contents = value;
        } else if (this.contents == null) {
          this.contents = Collection.collectionFromPath(this.schema, Array.from(path), value);
        } else if (assertCollection(this.contents)) {
          this.contents.setIn(path, value);
        }
      }
      /**
       * Change the YAML version and schema used by the document.
       * A `null` version disables support for directives, explicit tags, anchors, and aliases.
       * It also requires the `schema` option to be given as a `Schema` instance value.
       *
       * Overrides all previously set schema options.
       */
      setSchema(version, options = {}) {
        if (typeof version === "number")
          version = String(version);
        let opt;
        switch (version) {
          case "1.1":
            if (this.directives)
              this.directives.yaml.version = "1.1";
            else
              this.directives = new directives.Directives({ version: "1.1" });
            opt = { resolveKnownTags: false, schema: "yaml-1.1" };
            break;
          case "1.2":
          case "next":
            if (this.directives)
              this.directives.yaml.version = version;
            else
              this.directives = new directives.Directives({ version });
            opt = { resolveKnownTags: true, schema: "core" };
            break;
          case null:
            if (this.directives)
              delete this.directives;
            opt = null;
            break;
          default: {
            const sv = JSON.stringify(version);
            throw new Error(`Expected '1.1', '1.2' or null as first argument, but found: ${sv}`);
          }
        }
        if (options.schema instanceof Object)
          this.schema = options.schema;
        else if (opt)
          this.schema = new Schema.Schema(Object.assign(opt, options));
        else
          throw new Error(`With a null YAML version, the { schema: Schema } option is required`);
      }
      // json & jsonArg are only used from toJSON()
      toJS({ json, jsonArg, mapAsMap, maxAliasCount, onAnchor, reviver } = {}) {
        const ctx = {
          anchors: /* @__PURE__ */ new Map(),
          doc: this,
          keep: !json,
          mapAsMap: mapAsMap === true,
          mapKeyWarned: false,
          maxAliasCount: typeof maxAliasCount === "number" ? maxAliasCount : 100
        };
        const res = toJS.toJS(this.contents, jsonArg ?? "", ctx);
        if (typeof onAnchor === "function")
          for (const { count, res: res2 } of ctx.anchors.values())
            onAnchor(res2, count);
        return typeof reviver === "function" ? applyReviver.applyReviver(reviver, { "": res }, "", res) : res;
      }
      /**
       * A JSON representation of the document `contents`.
       *
       * @param jsonArg Used by `JSON.stringify` to indicate the array index or
       *   property name.
       */
      toJSON(jsonArg, onAnchor) {
        return this.toJS({ json: true, jsonArg, mapAsMap: false, onAnchor });
      }
      /** A YAML representation of the document. */
      toString(options = {}) {
        if (this.errors.length > 0)
          throw new Error("Document with errors cannot be stringified");
        if ("indent" in options && (!Number.isInteger(options.indent) || Number(options.indent) <= 0)) {
          const s = JSON.stringify(options.indent);
          throw new Error(`"indent" option must be a positive integer, not ${s}`);
        }
        return stringifyDocument.stringifyDocument(this, options);
      }
    };
    function assertCollection(contents) {
      if (identity.isCollection(contents))
        return true;
      throw new Error("Expected a YAML collection as document contents");
    }
    exports.Document = Document2;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/errors.js
var require_errors = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/errors.js"(exports) {
    "use strict";
    var YAMLError = class extends Error {
      constructor(name, pos, code, message) {
        super();
        this.name = name;
        this.code = code;
        this.message = message;
        this.pos = pos;
      }
    };
    var YAMLParseError = class extends YAMLError {
      constructor(pos, code, message) {
        super("YAMLParseError", pos, code, message);
      }
    };
    var YAMLWarning = class extends YAMLError {
      constructor(pos, code, message) {
        super("YAMLWarning", pos, code, message);
      }
    };
    var prettifyError = (src, lc) => (error) => {
      if (error.pos[0] === -1)
        return;
      error.linePos = error.pos.map((pos) => lc.linePos(pos));
      const { line, col } = error.linePos[0];
      error.message += ` at line ${line}, column ${col}`;
      let ci = col - 1;
      let lineStr = src.substring(lc.lineStarts[line - 1], lc.lineStarts[line]).replace(/[\n\r]+$/, "");
      if (ci >= 60 && lineStr.length > 80) {
        const trimStart = Math.min(ci - 39, lineStr.length - 79);
        lineStr = "\u2026" + lineStr.substring(trimStart);
        ci -= trimStart - 1;
      }
      if (lineStr.length > 80)
        lineStr = lineStr.substring(0, 79) + "\u2026";
      if (line > 1 && /^ *$/.test(lineStr.substring(0, ci))) {
        let prev = src.substring(lc.lineStarts[line - 2], lc.lineStarts[line - 1]);
        if (prev.length > 80)
          prev = prev.substring(0, 79) + "\u2026\n";
        lineStr = prev + lineStr;
      }
      if (/[^ ]/.test(lineStr)) {
        let count = 1;
        const end = error.linePos[1];
        if (end?.line === line && end.col > col) {
          count = Math.max(1, Math.min(end.col - col, 80 - ci));
        }
        const pointer = " ".repeat(ci) + "^".repeat(count);
        error.message += `:

${lineStr}
${pointer}
`;
      }
    };
    exports.YAMLError = YAMLError;
    exports.YAMLParseError = YAMLParseError;
    exports.YAMLWarning = YAMLWarning;
    exports.prettifyError = prettifyError;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/compose/resolve-props.js
var require_resolve_props = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/compose/resolve-props.js"(exports) {
    "use strict";
    function resolveProps(tokens, { flow, indicator, next, offset, onError, parentIndent, startOnNewline }) {
      let spaceBefore = false;
      let atNewline = startOnNewline;
      let hasSpace = startOnNewline;
      let comment = "";
      let commentSep = "";
      let hasNewline = false;
      let reqSpace = false;
      let tab = null;
      let anchor = null;
      let tag = null;
      let newlineAfterProp = null;
      let comma = null;
      let found = null;
      let start = null;
      for (const token of tokens) {
        if (reqSpace) {
          if (token.type !== "space" && token.type !== "newline" && token.type !== "comma")
            onError(token.offset, "MISSING_CHAR", "Tags and anchors must be separated from the next token by white space");
          reqSpace = false;
        }
        if (tab) {
          if (atNewline && token.type !== "comment" && token.type !== "newline") {
            onError(tab, "TAB_AS_INDENT", "Tabs are not allowed as indentation");
          }
          tab = null;
        }
        switch (token.type) {
          case "space":
            if (!flow && (indicator !== "doc-start" || next?.type !== "flow-collection") && token.source.includes("	")) {
              tab = token;
            }
            hasSpace = true;
            break;
          case "comment": {
            if (!hasSpace)
              onError(token, "MISSING_CHAR", "Comments must be separated from other tokens by white space characters");
            const cb = token.source.substring(1) || " ";
            if (!comment)
              comment = cb;
            else
              comment += commentSep + cb;
            commentSep = "";
            atNewline = false;
            break;
          }
          case "newline":
            if (atNewline) {
              if (comment)
                comment += token.source;
              else if (!found || indicator !== "seq-item-ind")
                spaceBefore = true;
            } else
              commentSep += token.source;
            atNewline = true;
            hasNewline = true;
            if (anchor || tag)
              newlineAfterProp = token;
            hasSpace = true;
            break;
          case "anchor":
            if (anchor)
              onError(token, "MULTIPLE_ANCHORS", "A node can have at most one anchor");
            if (token.source.endsWith(":"))
              onError(token.offset + token.source.length - 1, "BAD_ALIAS", "Anchor ending in : is ambiguous", true);
            anchor = token;
            start ?? (start = token.offset);
            atNewline = false;
            hasSpace = false;
            reqSpace = true;
            break;
          case "tag": {
            if (tag)
              onError(token, "MULTIPLE_TAGS", "A node can have at most one tag");
            tag = token;
            start ?? (start = token.offset);
            atNewline = false;
            hasSpace = false;
            reqSpace = true;
            break;
          }
          case indicator:
            if (anchor || tag)
              onError(token, "BAD_PROP_ORDER", `Anchors and tags must be after the ${token.source} indicator`);
            if (found)
              onError(token, "UNEXPECTED_TOKEN", `Unexpected ${token.source} in ${flow ?? "collection"}`);
            found = token;
            atNewline = indicator === "seq-item-ind" || indicator === "explicit-key-ind";
            hasSpace = false;
            break;
          case "comma":
            if (flow) {
              if (comma)
                onError(token, "UNEXPECTED_TOKEN", `Unexpected , in ${flow}`);
              comma = token;
              atNewline = false;
              hasSpace = false;
              break;
            }
          // else fallthrough
          default:
            onError(token, "UNEXPECTED_TOKEN", `Unexpected ${token.type} token`);
            atNewline = false;
            hasSpace = false;
        }
      }
      const last = tokens[tokens.length - 1];
      const end = last ? last.offset + last.source.length : offset;
      if (reqSpace && next && next.type !== "space" && next.type !== "newline" && next.type !== "comma" && (next.type !== "scalar" || next.source !== "")) {
        onError(next.offset, "MISSING_CHAR", "Tags and anchors must be separated from the next token by white space");
      }
      if (tab && (atNewline && tab.indent <= parentIndent || next?.type === "block-map" || next?.type === "block-seq"))
        onError(tab, "TAB_AS_INDENT", "Tabs are not allowed as indentation");
      return {
        comma,
        found,
        spaceBefore,
        comment,
        hasNewline,
        anchor,
        tag,
        newlineAfterProp,
        end,
        start: start ?? end
      };
    }
    exports.resolveProps = resolveProps;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/compose/util-contains-newline.js
var require_util_contains_newline = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/compose/util-contains-newline.js"(exports) {
    "use strict";
    function containsNewline(key) {
      if (!key)
        return null;
      switch (key.type) {
        case "alias":
        case "scalar":
        case "double-quoted-scalar":
        case "single-quoted-scalar":
          if (key.source.includes("\n"))
            return true;
          if (key.end) {
            for (const st of key.end)
              if (st.type === "newline")
                return true;
          }
          return false;
        case "flow-collection":
          for (const it of key.items) {
            for (const st of it.start)
              if (st.type === "newline")
                return true;
            if (it.sep) {
              for (const st of it.sep)
                if (st.type === "newline")
                  return true;
            }
            if (containsNewline(it.key) || containsNewline(it.value))
              return true;
          }
          return false;
        default:
          return true;
      }
    }
    exports.containsNewline = containsNewline;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/compose/util-flow-indent-check.js
var require_util_flow_indent_check = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/compose/util-flow-indent-check.js"(exports) {
    "use strict";
    var utilContainsNewline = require_util_contains_newline();
    function flowIndentCheck(indent, fc, onError) {
      if (fc?.type === "flow-collection") {
        const end = fc.end[0];
        if (end.indent === indent && (end.source === "]" || end.source === "}") && utilContainsNewline.containsNewline(fc)) {
          const msg = "Flow end indicator should be more indented than parent";
          onError(end, "BAD_INDENT", msg, true);
        }
      }
    }
    exports.flowIndentCheck = flowIndentCheck;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/compose/util-map-includes.js
var require_util_map_includes = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/compose/util-map-includes.js"(exports) {
    "use strict";
    var identity = require_identity();
    function mapIncludes(ctx, items, search) {
      const { uniqueKeys } = ctx.options;
      if (uniqueKeys === false)
        return false;
      const isEqual = typeof uniqueKeys === "function" ? uniqueKeys : (a, b) => a === b || identity.isScalar(a) && identity.isScalar(b) && a.value === b.value;
      return items.some((pair) => isEqual(pair.key, search));
    }
    exports.mapIncludes = mapIncludes;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/compose/resolve-block-map.js
var require_resolve_block_map = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/compose/resolve-block-map.js"(exports) {
    "use strict";
    var Pair = require_Pair();
    var YAMLMap = require_YAMLMap();
    var resolveProps = require_resolve_props();
    var utilContainsNewline = require_util_contains_newline();
    var utilFlowIndentCheck = require_util_flow_indent_check();
    var utilMapIncludes = require_util_map_includes();
    var startColMsg = "All mapping items must start at the same column";
    function resolveBlockMap({ composeNode, composeEmptyNode }, ctx, bm, onError, tag) {
      const NodeClass = tag?.nodeClass ?? YAMLMap.YAMLMap;
      const map2 = new NodeClass(ctx.schema);
      if (ctx.atRoot)
        ctx.atRoot = false;
      let offset = bm.offset;
      let commentEnd = null;
      for (const collItem of bm.items) {
        const { start, key, sep, value } = collItem;
        const keyProps = resolveProps.resolveProps(start, {
          indicator: "explicit-key-ind",
          next: key ?? sep?.[0],
          offset,
          onError,
          parentIndent: bm.indent,
          startOnNewline: true
        });
        const implicitKey = !keyProps.found;
        if (implicitKey) {
          if (key) {
            if (key.type === "block-seq")
              onError(offset, "BLOCK_AS_IMPLICIT_KEY", "A block sequence may not be used as an implicit map key");
            else if ("indent" in key && key.indent !== bm.indent)
              onError(offset, "BAD_INDENT", startColMsg);
          }
          if (!keyProps.anchor && !keyProps.tag && !sep) {
            commentEnd = keyProps.end;
            if (keyProps.comment) {
              if (map2.comment)
                map2.comment += "\n" + keyProps.comment;
              else
                map2.comment = keyProps.comment;
            }
            continue;
          }
          if (keyProps.newlineAfterProp || utilContainsNewline.containsNewline(key)) {
            onError(key ?? start[start.length - 1], "MULTILINE_IMPLICIT_KEY", "Implicit keys need to be on a single line");
          }
        } else if (keyProps.found?.indent !== bm.indent) {
          onError(offset, "BAD_INDENT", startColMsg);
        }
        ctx.atKey = true;
        const keyStart = keyProps.end;
        const keyNode = key ? composeNode(ctx, key, keyProps, onError) : composeEmptyNode(ctx, keyStart, start, null, keyProps, onError);
        if (ctx.schema.compat)
          utilFlowIndentCheck.flowIndentCheck(bm.indent, key, onError);
        ctx.atKey = false;
        if (utilMapIncludes.mapIncludes(ctx, map2.items, keyNode))
          onError(keyStart, "DUPLICATE_KEY", "Map keys must be unique");
        const valueProps = resolveProps.resolveProps(sep ?? [], {
          indicator: "map-value-ind",
          next: value,
          offset: keyNode.range[2],
          onError,
          parentIndent: bm.indent,
          startOnNewline: !key || key.type === "block-scalar"
        });
        offset = valueProps.end;
        if (valueProps.found) {
          if (implicitKey) {
            if (value?.type === "block-map" && !valueProps.hasNewline)
              onError(offset, "BLOCK_AS_IMPLICIT_KEY", "Nested mappings are not allowed in compact mappings");
            if (ctx.options.strict && keyProps.start < valueProps.found.offset - 1024)
              onError(keyNode.range, "KEY_OVER_1024_CHARS", "The : indicator must be at most 1024 chars after the start of an implicit block mapping key");
          }
          const valueNode = value ? composeNode(ctx, value, valueProps, onError) : composeEmptyNode(ctx, offset, sep, null, valueProps, onError);
          if (ctx.schema.compat)
            utilFlowIndentCheck.flowIndentCheck(bm.indent, value, onError);
          offset = valueNode.range[2];
          const pair = new Pair.Pair(keyNode, valueNode);
          if (ctx.options.keepSourceTokens)
            pair.srcToken = collItem;
          map2.items.push(pair);
        } else {
          if (implicitKey)
            onError(keyNode.range, "MISSING_CHAR", "Implicit map keys need to be followed by map values");
          if (valueProps.comment) {
            if (keyNode.comment)
              keyNode.comment += "\n" + valueProps.comment;
            else
              keyNode.comment = valueProps.comment;
          }
          const pair = new Pair.Pair(keyNode);
          if (ctx.options.keepSourceTokens)
            pair.srcToken = collItem;
          map2.items.push(pair);
        }
      }
      if (commentEnd && commentEnd < offset)
        onError(commentEnd, "IMPOSSIBLE", "Map comment with trailing content");
      map2.range = [bm.offset, offset, commentEnd ?? offset];
      return map2;
    }
    exports.resolveBlockMap = resolveBlockMap;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/compose/resolve-block-seq.js
var require_resolve_block_seq = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/compose/resolve-block-seq.js"(exports) {
    "use strict";
    var YAMLSeq = require_YAMLSeq();
    var resolveProps = require_resolve_props();
    var utilFlowIndentCheck = require_util_flow_indent_check();
    function resolveBlockSeq({ composeNode, composeEmptyNode }, ctx, bs, onError, tag) {
      const NodeClass = tag?.nodeClass ?? YAMLSeq.YAMLSeq;
      const seq = new NodeClass(ctx.schema);
      if (ctx.atRoot)
        ctx.atRoot = false;
      if (ctx.atKey)
        ctx.atKey = false;
      let offset = bs.offset;
      let commentEnd = null;
      for (const { start, value } of bs.items) {
        const props = resolveProps.resolveProps(start, {
          indicator: "seq-item-ind",
          next: value,
          offset,
          onError,
          parentIndent: bs.indent,
          startOnNewline: true
        });
        if (!props.found) {
          if (props.anchor || props.tag || value) {
            if (value?.type === "block-seq")
              onError(props.end, "BAD_INDENT", "All sequence items must start at the same column");
            else
              onError(offset, "MISSING_CHAR", "Sequence item without - indicator");
          } else {
            commentEnd = props.end;
            if (props.comment)
              seq.comment = props.comment;
            continue;
          }
        }
        const node = value ? composeNode(ctx, value, props, onError) : composeEmptyNode(ctx, props.end, start, null, props, onError);
        if (ctx.schema.compat)
          utilFlowIndentCheck.flowIndentCheck(bs.indent, value, onError);
        offset = node.range[2];
        seq.items.push(node);
      }
      seq.range = [bs.offset, offset, commentEnd ?? offset];
      return seq;
    }
    exports.resolveBlockSeq = resolveBlockSeq;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/compose/resolve-end.js
var require_resolve_end = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/compose/resolve-end.js"(exports) {
    "use strict";
    function resolveEnd(end, offset, reqSpace, onError) {
      let comment = "";
      if (end) {
        let hasSpace = false;
        let sep = "";
        for (const token of end) {
          const { source, type } = token;
          switch (type) {
            case "space":
              hasSpace = true;
              break;
            case "comment": {
              if (reqSpace && !hasSpace)
                onError(token, "MISSING_CHAR", "Comments must be separated from other tokens by white space characters");
              const cb = source.substring(1) || " ";
              if (!comment)
                comment = cb;
              else
                comment += sep + cb;
              sep = "";
              break;
            }
            case "newline":
              if (comment)
                sep += source;
              hasSpace = true;
              break;
            default:
              onError(token, "UNEXPECTED_TOKEN", `Unexpected ${type} at node end`);
          }
          offset += source.length;
        }
      }
      return { comment, offset };
    }
    exports.resolveEnd = resolveEnd;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/compose/resolve-flow-collection.js
var require_resolve_flow_collection = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/compose/resolve-flow-collection.js"(exports) {
    "use strict";
    var identity = require_identity();
    var Pair = require_Pair();
    var YAMLMap = require_YAMLMap();
    var YAMLSeq = require_YAMLSeq();
    var resolveEnd = require_resolve_end();
    var resolveProps = require_resolve_props();
    var utilContainsNewline = require_util_contains_newline();
    var utilMapIncludes = require_util_map_includes();
    var blockMsg = "Block collections are not allowed within flow collections";
    var isBlock = (token) => token && (token.type === "block-map" || token.type === "block-seq");
    function resolveFlowCollection({ composeNode, composeEmptyNode }, ctx, fc, onError, tag) {
      const isMap2 = fc.start.source === "{";
      const fcName = isMap2 ? "flow map" : "flow sequence";
      const NodeClass = tag?.nodeClass ?? (isMap2 ? YAMLMap.YAMLMap : YAMLSeq.YAMLSeq);
      const coll = new NodeClass(ctx.schema);
      coll.flow = true;
      const atRoot = ctx.atRoot;
      if (atRoot)
        ctx.atRoot = false;
      if (ctx.atKey)
        ctx.atKey = false;
      let offset = fc.offset + fc.start.source.length;
      for (let i = 0; i < fc.items.length; ++i) {
        const collItem = fc.items[i];
        const { start, key, sep, value } = collItem;
        const props = resolveProps.resolveProps(start, {
          flow: fcName,
          indicator: "explicit-key-ind",
          next: key ?? sep?.[0],
          offset,
          onError,
          parentIndent: fc.indent,
          startOnNewline: false
        });
        if (!props.found) {
          if (!props.anchor && !props.tag && !sep && !value) {
            if (i === 0 && props.comma)
              onError(props.comma, "UNEXPECTED_TOKEN", `Unexpected , in ${fcName}`);
            else if (i < fc.items.length - 1)
              onError(props.start, "UNEXPECTED_TOKEN", `Unexpected empty item in ${fcName}`);
            if (props.comment) {
              if (coll.comment)
                coll.comment += "\n" + props.comment;
              else
                coll.comment = props.comment;
            }
            offset = props.end;
            continue;
          }
          if (!isMap2 && ctx.options.strict && utilContainsNewline.containsNewline(key))
            onError(
              key,
              // checked by containsNewline()
              "MULTILINE_IMPLICIT_KEY",
              "Implicit keys of flow sequence pairs need to be on a single line"
            );
        }
        if (i === 0) {
          if (props.comma)
            onError(props.comma, "UNEXPECTED_TOKEN", `Unexpected , in ${fcName}`);
        } else {
          if (!props.comma)
            onError(props.start, "MISSING_CHAR", `Missing , between ${fcName} items`);
          if (props.comment) {
            let prevItemComment = "";
            loop: for (const st of start) {
              switch (st.type) {
                case "comma":
                case "space":
                  break;
                case "comment":
                  prevItemComment = st.source.substring(1);
                  break loop;
                default:
                  break loop;
              }
            }
            if (prevItemComment) {
              let prev = coll.items[coll.items.length - 1];
              if (identity.isPair(prev))
                prev = prev.value ?? prev.key;
              if (prev.comment)
                prev.comment += "\n" + prevItemComment;
              else
                prev.comment = prevItemComment;
              props.comment = props.comment.substring(prevItemComment.length + 1);
            }
          }
        }
        if (!isMap2 && !sep && !props.found) {
          const valueNode = value ? composeNode(ctx, value, props, onError) : composeEmptyNode(ctx, props.end, sep, null, props, onError);
          coll.items.push(valueNode);
          offset = valueNode.range[2];
          if (isBlock(value))
            onError(valueNode.range, "BLOCK_IN_FLOW", blockMsg);
        } else {
          ctx.atKey = true;
          const keyStart = props.end;
          const keyNode = key ? composeNode(ctx, key, props, onError) : composeEmptyNode(ctx, keyStart, start, null, props, onError);
          if (isBlock(key))
            onError(keyNode.range, "BLOCK_IN_FLOW", blockMsg);
          ctx.atKey = false;
          const valueProps = resolveProps.resolveProps(sep ?? [], {
            flow: fcName,
            indicator: "map-value-ind",
            next: value,
            offset: keyNode.range[2],
            onError,
            parentIndent: fc.indent,
            startOnNewline: false
          });
          if (valueProps.found) {
            if (!isMap2 && !props.found && ctx.options.strict) {
              if (sep)
                for (const st of sep) {
                  if (st === valueProps.found)
                    break;
                  if (st.type === "newline") {
                    onError(st, "MULTILINE_IMPLICIT_KEY", "Implicit keys of flow sequence pairs need to be on a single line");
                    break;
                  }
                }
              if (props.start < valueProps.found.offset - 1024)
                onError(valueProps.found, "KEY_OVER_1024_CHARS", "The : indicator must be at most 1024 chars after the start of an implicit flow sequence key");
            }
          } else if (value) {
            if ("source" in value && value.source?.[0] === ":")
              onError(value, "MISSING_CHAR", `Missing space after : in ${fcName}`);
            else
              onError(valueProps.start, "MISSING_CHAR", `Missing , or : between ${fcName} items`);
          }
          const valueNode = value ? composeNode(ctx, value, valueProps, onError) : valueProps.found ? composeEmptyNode(ctx, valueProps.end, sep, null, valueProps, onError) : null;
          if (valueNode) {
            if (isBlock(value))
              onError(valueNode.range, "BLOCK_IN_FLOW", blockMsg);
          } else if (valueProps.comment) {
            if (keyNode.comment)
              keyNode.comment += "\n" + valueProps.comment;
            else
              keyNode.comment = valueProps.comment;
          }
          const pair = new Pair.Pair(keyNode, valueNode);
          if (ctx.options.keepSourceTokens)
            pair.srcToken = collItem;
          if (isMap2) {
            const map2 = coll;
            if (utilMapIncludes.mapIncludes(ctx, map2.items, keyNode))
              onError(keyStart, "DUPLICATE_KEY", "Map keys must be unique");
            map2.items.push(pair);
          } else {
            const map2 = new YAMLMap.YAMLMap(ctx.schema);
            map2.flow = true;
            map2.items.push(pair);
            const endRange = (valueNode ?? keyNode).range;
            map2.range = [keyNode.range[0], endRange[1], endRange[2]];
            coll.items.push(map2);
          }
          offset = valueNode ? valueNode.range[2] : valueProps.end;
        }
      }
      const expectedEnd = isMap2 ? "}" : "]";
      const [ce, ...ee] = fc.end;
      let cePos = offset;
      if (ce?.source === expectedEnd)
        cePos = ce.offset + ce.source.length;
      else {
        const name = fcName[0].toUpperCase() + fcName.substring(1);
        const msg = atRoot ? `${name} must end with a ${expectedEnd}` : `${name} in block collection must be sufficiently indented and end with a ${expectedEnd}`;
        onError(offset, atRoot ? "MISSING_CHAR" : "BAD_INDENT", msg);
        if (ce && ce.source.length !== 1)
          ee.unshift(ce);
      }
      if (ee.length > 0) {
        const end = resolveEnd.resolveEnd(ee, cePos, ctx.options.strict, onError);
        if (end.comment) {
          if (coll.comment)
            coll.comment += "\n" + end.comment;
          else
            coll.comment = end.comment;
        }
        coll.range = [fc.offset, cePos, end.offset];
      } else {
        coll.range = [fc.offset, cePos, cePos];
      }
      return coll;
    }
    exports.resolveFlowCollection = resolveFlowCollection;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/compose/compose-collection.js
var require_compose_collection = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/compose/compose-collection.js"(exports) {
    "use strict";
    var identity = require_identity();
    var Scalar = require_Scalar();
    var YAMLMap = require_YAMLMap();
    var YAMLSeq = require_YAMLSeq();
    var resolveBlockMap = require_resolve_block_map();
    var resolveBlockSeq = require_resolve_block_seq();
    var resolveFlowCollection = require_resolve_flow_collection();
    function resolveCollection(CN, ctx, token, onError, tagName, tag) {
      const coll = token.type === "block-map" ? resolveBlockMap.resolveBlockMap(CN, ctx, token, onError, tag) : token.type === "block-seq" ? resolveBlockSeq.resolveBlockSeq(CN, ctx, token, onError, tag) : resolveFlowCollection.resolveFlowCollection(CN, ctx, token, onError, tag);
      const Coll = coll.constructor;
      if (tagName === "!" || tagName === Coll.tagName) {
        coll.tag = Coll.tagName;
        return coll;
      }
      if (tagName)
        coll.tag = tagName;
      return coll;
    }
    function composeCollection(CN, ctx, token, props, onError) {
      const tagToken = props.tag;
      const tagName = !tagToken ? null : ctx.directives.tagName(tagToken.source, (msg) => onError(tagToken, "TAG_RESOLVE_FAILED", msg));
      if (token.type === "block-seq") {
        const { anchor, newlineAfterProp: nl } = props;
        const lastProp = anchor && tagToken ? anchor.offset > tagToken.offset ? anchor : tagToken : anchor ?? tagToken;
        if (lastProp && (!nl || nl.offset < lastProp.offset)) {
          const message = "Missing newline after block sequence props";
          onError(lastProp, "MISSING_CHAR", message);
        }
      }
      const expType = token.type === "block-map" ? "map" : token.type === "block-seq" ? "seq" : token.start.source === "{" ? "map" : "seq";
      if (!tagToken || !tagName || tagName === "!" || tagName === YAMLMap.YAMLMap.tagName && expType === "map" || tagName === YAMLSeq.YAMLSeq.tagName && expType === "seq") {
        return resolveCollection(CN, ctx, token, onError, tagName);
      }
      let tag = ctx.schema.tags.find((t) => t.tag === tagName && t.collection === expType);
      if (!tag) {
        const kt = ctx.schema.knownTags[tagName];
        if (kt?.collection === expType) {
          ctx.schema.tags.push(Object.assign({}, kt, { default: false }));
          tag = kt;
        } else {
          if (kt) {
            onError(tagToken, "BAD_COLLECTION_TYPE", `${kt.tag} used for ${expType} collection, but expects ${kt.collection ?? "scalar"}`, true);
          } else {
            onError(tagToken, "TAG_RESOLVE_FAILED", `Unresolved tag: ${tagName}`, true);
          }
          return resolveCollection(CN, ctx, token, onError, tagName);
        }
      }
      const coll = resolveCollection(CN, ctx, token, onError, tagName, tag);
      const res = tag.resolve?.(coll, (msg) => onError(tagToken, "TAG_RESOLVE_FAILED", msg), ctx.options) ?? coll;
      const node = identity.isNode(res) ? res : new Scalar.Scalar(res);
      node.range = coll.range;
      node.tag = tagName;
      if (tag?.format)
        node.format = tag.format;
      return node;
    }
    exports.composeCollection = composeCollection;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/compose/resolve-block-scalar.js
var require_resolve_block_scalar = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/compose/resolve-block-scalar.js"(exports) {
    "use strict";
    var Scalar = require_Scalar();
    function resolveBlockScalar(ctx, scalar2, onError) {
      const start = scalar2.offset;
      const header = parseBlockScalarHeader(scalar2, ctx.options.strict, onError);
      if (!header)
        return { value: "", type: null, comment: "", range: [start, start, start] };
      const type = header.mode === ">" ? Scalar.Scalar.BLOCK_FOLDED : Scalar.Scalar.BLOCK_LITERAL;
      const lines = scalar2.source ? splitLines(scalar2.source) : [];
      let chompStart = lines.length;
      for (let i = lines.length - 1; i >= 0; --i) {
        const content = lines[i][1];
        if (content === "" || content === "\r")
          chompStart = i;
        else
          break;
      }
      if (chompStart === 0) {
        const value2 = header.chomp === "+" && lines.length > 0 ? "\n".repeat(Math.max(1, lines.length - 1)) : "";
        let end2 = start + header.length;
        if (scalar2.source)
          end2 += scalar2.source.length;
        return { value: value2, type, comment: header.comment, range: [start, end2, end2] };
      }
      let trimIndent = scalar2.indent + header.indent;
      let offset = scalar2.offset + header.length;
      let contentStart = 0;
      for (let i = 0; i < chompStart; ++i) {
        const [indent, content] = lines[i];
        if (content === "" || content === "\r") {
          if (header.indent === 0 && indent.length > trimIndent)
            trimIndent = indent.length;
        } else {
          if (indent.length < trimIndent) {
            const message = "Block scalars with more-indented leading empty lines must use an explicit indentation indicator";
            onError(offset + indent.length, "MISSING_CHAR", message);
          }
          if (header.indent === 0)
            trimIndent = indent.length;
          contentStart = i;
          if (trimIndent === 0 && !ctx.atRoot) {
            const message = "Block scalar values in collections must be indented";
            onError(offset, "BAD_INDENT", message);
          }
          break;
        }
        offset += indent.length + content.length + 1;
      }
      for (let i = lines.length - 1; i >= chompStart; --i) {
        if (lines[i][0].length > trimIndent)
          chompStart = i + 1;
      }
      let value = "";
      let sep = "";
      let prevMoreIndented = false;
      for (let i = 0; i < contentStart; ++i)
        value += lines[i][0].slice(trimIndent) + "\n";
      for (let i = contentStart; i < chompStart; ++i) {
        let [indent, content] = lines[i];
        offset += indent.length + content.length + 1;
        const crlf = content[content.length - 1] === "\r";
        if (crlf)
          content = content.slice(0, -1);
        if (content && indent.length < trimIndent) {
          const src = header.indent ? "explicit indentation indicator" : "first line";
          const message = `Block scalar lines must not be less indented than their ${src}`;
          onError(offset - content.length - (crlf ? 2 : 1), "BAD_INDENT", message);
          indent = "";
        }
        if (type === Scalar.Scalar.BLOCK_LITERAL) {
          value += sep + indent.slice(trimIndent) + content;
          sep = "\n";
        } else if (indent.length > trimIndent || content[0] === "	") {
          if (sep === " ")
            sep = "\n";
          else if (!prevMoreIndented && sep === "\n")
            sep = "\n\n";
          value += sep + indent.slice(trimIndent) + content;
          sep = "\n";
          prevMoreIndented = true;
        } else if (content === "") {
          if (sep === "\n")
            value += "\n";
          else
            sep = "\n";
        } else {
          value += sep + content;
          sep = " ";
          prevMoreIndented = false;
        }
      }
      switch (header.chomp) {
        case "-":
          break;
        case "+":
          for (let i = chompStart; i < lines.length; ++i)
            value += "\n" + lines[i][0].slice(trimIndent);
          if (value[value.length - 1] !== "\n")
            value += "\n";
          break;
        default:
          value += "\n";
      }
      const end = start + header.length + scalar2.source.length;
      return { value, type, comment: header.comment, range: [start, end, end] };
    }
    function parseBlockScalarHeader({ offset, props }, strict, onError) {
      if (props[0].type !== "block-scalar-header") {
        onError(props[0], "IMPOSSIBLE", "Block scalar header not found");
        return null;
      }
      const { source } = props[0];
      const mode = source[0];
      let indent = 0;
      let chomp = "";
      let error = -1;
      for (let i = 1; i < source.length; ++i) {
        const ch = source[i];
        if (!chomp && (ch === "-" || ch === "+"))
          chomp = ch;
        else {
          const n = Number(ch);
          if (!indent && n)
            indent = n;
          else if (error === -1)
            error = offset + i;
        }
      }
      if (error !== -1)
        onError(error, "UNEXPECTED_TOKEN", `Block scalar header includes extra characters: ${source}`);
      let hasSpace = false;
      let comment = "";
      let length = source.length;
      for (let i = 1; i < props.length; ++i) {
        const token = props[i];
        switch (token.type) {
          case "space":
            hasSpace = true;
          // fallthrough
          case "newline":
            length += token.source.length;
            break;
          case "comment":
            if (strict && !hasSpace) {
              const message = "Comments must be separated from other tokens by white space characters";
              onError(token, "MISSING_CHAR", message);
            }
            length += token.source.length;
            comment = token.source.substring(1);
            break;
          case "error":
            onError(token, "UNEXPECTED_TOKEN", token.message);
            length += token.source.length;
            break;
          /* istanbul ignore next should not happen */
          default: {
            const message = `Unexpected token in block scalar header: ${token.type}`;
            onError(token, "UNEXPECTED_TOKEN", message);
            const ts = token.source;
            if (ts && typeof ts === "string")
              length += ts.length;
          }
        }
      }
      return { mode, indent, chomp, comment, length };
    }
    function splitLines(source) {
      const split = source.split(/\n( *)/);
      const first = split[0];
      const m = first.match(/^( *)/);
      const line0 = m?.[1] ? [m[1], first.slice(m[1].length)] : ["", first];
      const lines = [line0];
      for (let i = 1; i < split.length; i += 2)
        lines.push([split[i], split[i + 1]]);
      return lines;
    }
    exports.resolveBlockScalar = resolveBlockScalar;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/compose/resolve-flow-scalar.js
var require_resolve_flow_scalar = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/compose/resolve-flow-scalar.js"(exports) {
    "use strict";
    var Scalar = require_Scalar();
    var resolveEnd = require_resolve_end();
    function resolveFlowScalar(scalar2, strict, onError) {
      const { offset, type, source, end } = scalar2;
      let _type;
      let value;
      const _onError = (rel, code, msg) => onError(offset + rel, code, msg);
      switch (type) {
        case "scalar":
          _type = Scalar.Scalar.PLAIN;
          value = plainValue(source, _onError);
          break;
        case "single-quoted-scalar":
          _type = Scalar.Scalar.QUOTE_SINGLE;
          value = singleQuotedValue(source, _onError);
          break;
        case "double-quoted-scalar":
          _type = Scalar.Scalar.QUOTE_DOUBLE;
          value = doubleQuotedValue(source, _onError);
          break;
        /* istanbul ignore next should not happen */
        default:
          onError(scalar2, "UNEXPECTED_TOKEN", `Expected a flow scalar value, but found: ${type}`);
          return {
            value: "",
            type: null,
            comment: "",
            range: [offset, offset + source.length, offset + source.length]
          };
      }
      const valueEnd = offset + source.length;
      const re = resolveEnd.resolveEnd(end, valueEnd, strict, onError);
      return {
        value,
        type: _type,
        comment: re.comment,
        range: [offset, valueEnd, re.offset]
      };
    }
    function plainValue(source, onError) {
      let badChar = "";
      switch (source[0]) {
        /* istanbul ignore next should not happen */
        case "	":
          badChar = "a tab character";
          break;
        case ",":
          badChar = "flow indicator character ,";
          break;
        case "%":
          badChar = "directive indicator character %";
          break;
        case "|":
        case ">": {
          badChar = `block scalar indicator ${source[0]}`;
          break;
        }
        case "@":
        case "`": {
          badChar = `reserved character ${source[0]}`;
          break;
        }
      }
      if (badChar)
        onError(0, "BAD_SCALAR_START", `Plain value cannot start with ${badChar}`);
      return unfoldLines(source);
    }
    function singleQuotedValue(source, onError) {
      if (source[source.length - 1] !== "'" || source.length === 1)
        onError(source.length, "MISSING_CHAR", "Missing closing 'quote");
      return unfoldLines(source.slice(1, -1)).replace(/''/g, "'");
    }
    function unfoldLines(source) {
      const line = /(.*?)\r?\n/sy;
      let match = line.exec(source);
      if (!match)
        return source;
      let trimEnd, trimBoth;
      try {
        trimEnd = new RegExp("(?<![ 	])[ 	]+$");
        trimBoth = new RegExp("^[ 	]+|(?<![ 	])[ 	]+$", "g");
      } catch {
        trimEnd = /[ \t]+$/;
        trimBoth = /^[ \t]+|[ \t]+$/g;
      }
      let res = match[1].replace(trimEnd, "");
      let sep = " ";
      let pos = line.lastIndex;
      while (match = line.exec(source)) {
        const lm = match[1].replace(trimBoth, "");
        if (lm === "") {
          if (sep === "\n")
            res += sep;
          else
            sep = "\n";
        } else {
          res += sep + lm;
          sep = " ";
        }
        pos = line.lastIndex;
      }
      const last = /[ \t]*(.*)/sy;
      last.lastIndex = pos;
      match = last.exec(source);
      return res + sep + (match?.[1] ?? "");
    }
    function doubleQuotedValue(source, onError) {
      let res = "";
      for (let i = 1; i < source.length - 1; ++i) {
        const ch = source[i];
        if (ch === "\r" && source[i + 1] === "\n")
          continue;
        if (ch === "\n") {
          const { fold, offset } = foldNewline(source, i);
          res += fold;
          i = offset;
        } else if (ch === "\\") {
          let next = source[++i];
          const cc = escapeCodes[next];
          if (cc)
            res += cc;
          else if (next === "\n") {
            next = source[i + 1];
            while (next === " " || next === "	")
              next = source[++i + 1];
          } else if (next === "\r" && source[i + 1] === "\n") {
            next = source[++i + 1];
            while (next === " " || next === "	")
              next = source[++i + 1];
          } else if (next === "x" || next === "u" || next === "U") {
            const length = next === "x" ? 2 : next === "u" ? 4 : 8;
            res += parseCharCode(source, i + 1, length, onError);
            i += length;
          } else {
            const raw = source.substr(i - 1, 2);
            onError(i - 1, "BAD_DQ_ESCAPE", `Invalid escape sequence ${raw}`);
            res += raw;
          }
        } else if (ch === " " || ch === "	") {
          const wsStart = i;
          let next = source[i + 1];
          while (next === " " || next === "	")
            next = source[++i + 1];
          if (next !== "\n" && !(next === "\r" && source[i + 2] === "\n"))
            res += i > wsStart ? source.slice(wsStart, i + 1) : ch;
        } else {
          res += ch;
        }
      }
      if (source[source.length - 1] !== '"' || source.length === 1)
        onError(source.length, "MISSING_CHAR", 'Missing closing "quote');
      return res;
    }
    function foldNewline(source, offset) {
      let fold = "";
      let ch = source[offset + 1];
      while (ch === " " || ch === "	" || ch === "\n" || ch === "\r") {
        if (ch === "\r" && source[offset + 2] !== "\n")
          break;
        if (ch === "\n")
          fold += "\n";
        offset += 1;
        ch = source[offset + 1];
      }
      if (!fold)
        fold = " ";
      return { fold, offset };
    }
    var escapeCodes = {
      "0": "\0",
      // null character
      a: "\x07",
      // bell character
      b: "\b",
      // backspace
      e: "\x1B",
      // escape character
      f: "\f",
      // form feed
      n: "\n",
      // line feed
      r: "\r",
      // carriage return
      t: "	",
      // horizontal tab
      v: "\v",
      // vertical tab
      N: "\x85",
      // Unicode next line
      _: "\xA0",
      // Unicode non-breaking space
      L: "\u2028",
      // Unicode line separator
      P: "\u2029",
      // Unicode paragraph separator
      " ": " ",
      '"': '"',
      "/": "/",
      "\\": "\\",
      "	": "	"
    };
    function parseCharCode(source, offset, length, onError) {
      const cc = source.substr(offset, length);
      const ok = cc.length === length && /^[0-9a-fA-F]+$/.test(cc);
      const code = ok ? parseInt(cc, 16) : NaN;
      try {
        return String.fromCodePoint(code);
      } catch {
        const raw = source.substr(offset - 2, length + 2);
        onError(offset - 2, "BAD_DQ_ESCAPE", `Invalid escape sequence ${raw}`);
        return raw;
      }
    }
    exports.resolveFlowScalar = resolveFlowScalar;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/compose/compose-scalar.js
var require_compose_scalar = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/compose/compose-scalar.js"(exports) {
    "use strict";
    var identity = require_identity();
    var Scalar = require_Scalar();
    var resolveBlockScalar = require_resolve_block_scalar();
    var resolveFlowScalar = require_resolve_flow_scalar();
    function composeScalar(ctx, token, tagToken, onError) {
      const { value, type, comment, range } = token.type === "block-scalar" ? resolveBlockScalar.resolveBlockScalar(ctx, token, onError) : resolveFlowScalar.resolveFlowScalar(token, ctx.options.strict, onError);
      const tagName = tagToken ? ctx.directives.tagName(tagToken.source, (msg) => onError(tagToken, "TAG_RESOLVE_FAILED", msg)) : null;
      let tag;
      if (ctx.options.stringKeys && ctx.atKey) {
        tag = ctx.schema[identity.SCALAR];
      } else if (tagName)
        tag = findScalarTagByName(ctx.schema, value, tagName, tagToken, onError);
      else if (token.type === "scalar")
        tag = findScalarTagByTest(ctx, value, token, onError);
      else
        tag = ctx.schema[identity.SCALAR];
      let scalar2;
      try {
        const res = tag.resolve(value, (msg) => onError(tagToken ?? token, "TAG_RESOLVE_FAILED", msg), ctx.options);
        scalar2 = identity.isScalar(res) ? res : new Scalar.Scalar(res);
      } catch (error) {
        const msg = error instanceof Error ? error.message : String(error);
        onError(tagToken ?? token, "TAG_RESOLVE_FAILED", msg);
        scalar2 = new Scalar.Scalar(value);
      }
      scalar2.range = range;
      scalar2.source = value;
      if (type)
        scalar2.type = type;
      if (tagName)
        scalar2.tag = tagName;
      if (tag.format)
        scalar2.format = tag.format;
      if (comment)
        scalar2.comment = comment;
      return scalar2;
    }
    function findScalarTagByName(schema, value, tagName, tagToken, onError) {
      if (tagName === "!")
        return schema[identity.SCALAR];
      const matchWithTest = [];
      for (const tag of schema.tags) {
        if (!tag.collection && tag.tag === tagName) {
          if (tag.default && tag.test)
            matchWithTest.push(tag);
          else
            return tag;
        }
      }
      for (const tag of matchWithTest)
        if (tag.test?.test(value))
          return tag;
      const kt = schema.knownTags[tagName];
      if (kt && !kt.collection) {
        schema.tags.push(Object.assign({}, kt, { default: false, test: void 0 }));
        return kt;
      }
      onError(tagToken, "TAG_RESOLVE_FAILED", `Unresolved tag: ${tagName}`, tagName !== "tag:yaml.org,2002:str");
      return schema[identity.SCALAR];
    }
    function findScalarTagByTest({ atKey, directives, schema }, value, token, onError) {
      const tag = schema.tags.find((tag2) => (tag2.default === true || atKey && tag2.default === "key") && tag2.test?.test(value)) || schema[identity.SCALAR];
      if (schema.compat) {
        const compat = schema.compat.find((tag2) => tag2.default && tag2.test?.test(value)) ?? schema[identity.SCALAR];
        if (tag.tag !== compat.tag) {
          const ts = directives.tagString(tag.tag);
          const cs = directives.tagString(compat.tag);
          const msg = `Value may be parsed as either ${ts} or ${cs}`;
          onError(token, "TAG_RESOLVE_FAILED", msg, true);
        }
      }
      return tag;
    }
    exports.composeScalar = composeScalar;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/compose/util-empty-scalar-position.js
var require_util_empty_scalar_position = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/compose/util-empty-scalar-position.js"(exports) {
    "use strict";
    function emptyScalarPosition(offset, before, pos) {
      if (before) {
        pos ?? (pos = before.length);
        for (let i = pos - 1; i >= 0; --i) {
          let st = before[i];
          switch (st.type) {
            case "space":
            case "comment":
            case "newline":
              offset -= st.source.length;
              continue;
          }
          st = before[++i];
          while (st?.type === "space") {
            offset += st.source.length;
            st = before[++i];
          }
          break;
        }
      }
      return offset;
    }
    exports.emptyScalarPosition = emptyScalarPosition;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/compose/compose-node.js
var require_compose_node = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/compose/compose-node.js"(exports) {
    "use strict";
    var Alias = require_Alias();
    var identity = require_identity();
    var composeCollection = require_compose_collection();
    var composeScalar = require_compose_scalar();
    var resolveEnd = require_resolve_end();
    var utilEmptyScalarPosition = require_util_empty_scalar_position();
    var CN = { composeNode, composeEmptyNode };
    function composeNode(ctx, token, props, onError) {
      const atKey = ctx.atKey;
      const { spaceBefore, comment, anchor, tag } = props;
      let node;
      let isSrcToken = true;
      switch (token.type) {
        case "alias":
          node = composeAlias(ctx, token, onError);
          if (anchor || tag)
            onError(token, "ALIAS_PROPS", "An alias node must not specify any properties");
          break;
        case "scalar":
        case "single-quoted-scalar":
        case "double-quoted-scalar":
        case "block-scalar":
          node = composeScalar.composeScalar(ctx, token, tag, onError);
          if (anchor)
            node.anchor = anchor.source.substring(1);
          break;
        case "block-map":
        case "block-seq":
        case "flow-collection":
          try {
            node = composeCollection.composeCollection(CN, ctx, token, props, onError);
            if (anchor)
              node.anchor = anchor.source.substring(1);
          } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            onError(token, "RESOURCE_EXHAUSTION", message);
          }
          break;
        default: {
          const message = token.type === "error" ? token.message : `Unsupported token (type: ${token.type})`;
          onError(token, "UNEXPECTED_TOKEN", message);
          isSrcToken = false;
        }
      }
      node ?? (node = composeEmptyNode(ctx, token.offset, void 0, null, props, onError));
      if (anchor && node.anchor === "")
        onError(anchor, "BAD_ALIAS", "Anchor cannot be an empty string");
      if (atKey && ctx.options.stringKeys && (!identity.isScalar(node) || typeof node.value !== "string" || node.tag && node.tag !== "tag:yaml.org,2002:str")) {
        const msg = "With stringKeys, all keys must be strings";
        onError(tag ?? token, "NON_STRING_KEY", msg);
      }
      if (spaceBefore)
        node.spaceBefore = true;
      if (comment) {
        if (token.type === "scalar" && token.source === "")
          node.comment = comment;
        else
          node.commentBefore = comment;
      }
      if (ctx.options.keepSourceTokens && isSrcToken)
        node.srcToken = token;
      return node;
    }
    function composeEmptyNode(ctx, offset, before, pos, { spaceBefore, comment, anchor, tag, end }, onError) {
      const token = {
        type: "scalar",
        offset: utilEmptyScalarPosition.emptyScalarPosition(offset, before, pos),
        indent: -1,
        source: ""
      };
      const node = composeScalar.composeScalar(ctx, token, tag, onError);
      if (anchor) {
        node.anchor = anchor.source.substring(1);
        if (node.anchor === "")
          onError(anchor, "BAD_ALIAS", "Anchor cannot be an empty string");
      }
      if (spaceBefore)
        node.spaceBefore = true;
      if (comment) {
        node.comment = comment;
        node.range[2] = end;
      }
      return node;
    }
    function composeAlias({ options }, { offset, source, end }, onError) {
      const alias = new Alias.Alias(source.substring(1));
      if (alias.source === "")
        onError(offset, "BAD_ALIAS", "Alias cannot be an empty string");
      if (alias.source.endsWith(":"))
        onError(offset + source.length - 1, "BAD_ALIAS", "Alias ending in : is ambiguous", true);
      const valueEnd = offset + source.length;
      const re = resolveEnd.resolveEnd(end, valueEnd, options.strict, onError);
      alias.range = [offset, valueEnd, re.offset];
      if (re.comment)
        alias.comment = re.comment;
      return alias;
    }
    exports.composeEmptyNode = composeEmptyNode;
    exports.composeNode = composeNode;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/compose/compose-doc.js
var require_compose_doc = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/compose/compose-doc.js"(exports) {
    "use strict";
    var Document2 = require_Document();
    var composeNode = require_compose_node();
    var resolveEnd = require_resolve_end();
    var resolveProps = require_resolve_props();
    function composeDoc(options, directives, { offset, start, value, end }, onError) {
      const opts = Object.assign({ _directives: directives }, options);
      const doc = new Document2.Document(void 0, opts);
      const ctx = {
        atKey: false,
        atRoot: true,
        directives: doc.directives,
        options: doc.options,
        schema: doc.schema
      };
      const props = resolveProps.resolveProps(start, {
        indicator: "doc-start",
        next: value ?? end?.[0],
        offset,
        onError,
        parentIndent: 0,
        startOnNewline: true
      });
      if (props.found) {
        doc.directives.docStart = true;
        if (value && (value.type === "block-map" || value.type === "block-seq") && !props.hasNewline)
          onError(props.end, "MISSING_CHAR", "Block collection cannot start on same line with directives-end marker");
      }
      doc.contents = value ? composeNode.composeNode(ctx, value, props, onError) : composeNode.composeEmptyNode(ctx, props.end, start, null, props, onError);
      const contentEnd = doc.contents.range[2];
      const re = resolveEnd.resolveEnd(end, contentEnd, false, onError);
      if (re.comment)
        doc.comment = re.comment;
      doc.range = [offset, contentEnd, re.offset];
      return doc;
    }
    exports.composeDoc = composeDoc;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/compose/composer.js
var require_composer = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/compose/composer.js"(exports) {
    "use strict";
    var node_process = __require("process");
    var directives = require_directives();
    var Document2 = require_Document();
    var errors = require_errors();
    var identity = require_identity();
    var composeDoc = require_compose_doc();
    var resolveEnd = require_resolve_end();
    function getErrorPos(src) {
      if (typeof src === "number")
        return [src, src + 1];
      if (Array.isArray(src))
        return src.length === 2 ? src : [src[0], src[1]];
      const { offset, source } = src;
      return [offset, offset + (typeof source === "string" ? source.length : 1)];
    }
    function parsePrelude(prelude) {
      let comment = "";
      let atComment = false;
      let afterEmptyLine = false;
      for (let i = 0; i < prelude.length; ++i) {
        const source = prelude[i];
        switch (source[0]) {
          case "#":
            comment += (comment === "" ? "" : afterEmptyLine ? "\n\n" : "\n") + (source.substring(1) || " ");
            atComment = true;
            afterEmptyLine = false;
            break;
          case "%":
            if (prelude[i + 1]?.[0] !== "#")
              i += 1;
            atComment = false;
            break;
          default:
            if (!atComment)
              afterEmptyLine = true;
            atComment = false;
        }
      }
      return { comment, afterEmptyLine };
    }
    var Composer = class {
      constructor(options = {}) {
        this.doc = null;
        this.atDirectives = false;
        this.prelude = [];
        this.errors = [];
        this.warnings = [];
        this.onError = (source, code, message, warning) => {
          const pos = getErrorPos(source);
          if (warning)
            this.warnings.push(new errors.YAMLWarning(pos, code, message));
          else
            this.errors.push(new errors.YAMLParseError(pos, code, message));
        };
        this.directives = new directives.Directives({ version: options.version || "1.2" });
        this.options = options;
      }
      decorate(doc, afterDoc) {
        const { comment, afterEmptyLine } = parsePrelude(this.prelude);
        if (comment) {
          const dc = doc.contents;
          if (afterDoc) {
            doc.comment = doc.comment ? `${doc.comment}
${comment}` : comment;
          } else if (afterEmptyLine || doc.directives.docStart || !dc) {
            doc.commentBefore = comment;
          } else if (identity.isCollection(dc) && !dc.flow && dc.items.length > 0) {
            let it = dc.items[0];
            if (identity.isPair(it))
              it = it.key;
            const cb = it.commentBefore;
            it.commentBefore = cb ? `${comment}
${cb}` : comment;
          } else {
            const cb = dc.commentBefore;
            dc.commentBefore = cb ? `${comment}
${cb}` : comment;
          }
        }
        if (afterDoc) {
          for (let i = 0; i < this.errors.length; ++i)
            doc.errors.push(this.errors[i]);
          for (let i = 0; i < this.warnings.length; ++i)
            doc.warnings.push(this.warnings[i]);
        } else {
          doc.errors = this.errors;
          doc.warnings = this.warnings;
        }
        this.prelude = [];
        this.errors = [];
        this.warnings = [];
      }
      /**
       * Current stream status information.
       *
       * Mostly useful at the end of input for an empty stream.
       */
      streamInfo() {
        return {
          comment: parsePrelude(this.prelude).comment,
          directives: this.directives,
          errors: this.errors,
          warnings: this.warnings
        };
      }
      /**
       * Compose tokens into documents.
       *
       * @param forceDoc - If the stream contains no document, still emit a final document including any comments and directives that would be applied to a subsequent document.
       * @param endOffset - Should be set if `forceDoc` is also set, to set the document range end and to indicate errors correctly.
       */
      *compose(tokens, forceDoc = false, endOffset = -1) {
        for (const token of tokens)
          yield* this.next(token);
        yield* this.end(forceDoc, endOffset);
      }
      /** Advance the composer by one CST token. */
      *next(token) {
        if (node_process.env.LOG_STREAM)
          console.dir(token, { depth: null });
        switch (token.type) {
          case "directive":
            this.directives.add(token.source, (offset, message, warning) => {
              const pos = getErrorPos(token);
              pos[0] += offset;
              this.onError(pos, "BAD_DIRECTIVE", message, warning);
            });
            this.prelude.push(token.source);
            this.atDirectives = true;
            break;
          case "document": {
            const doc = composeDoc.composeDoc(this.options, this.directives, token, this.onError);
            if (this.atDirectives && !doc.directives.docStart)
              this.onError(token, "MISSING_CHAR", "Missing directives-end/doc-start indicator line");
            this.decorate(doc, false);
            if (this.doc)
              yield this.doc;
            this.doc = doc;
            this.atDirectives = false;
            break;
          }
          case "byte-order-mark":
          case "space":
            break;
          case "comment":
          case "newline":
            this.prelude.push(token.source);
            break;
          case "error": {
            const msg = token.source ? `${token.message}: ${JSON.stringify(token.source)}` : token.message;
            const error = new errors.YAMLParseError(getErrorPos(token), "UNEXPECTED_TOKEN", msg);
            if (this.atDirectives || !this.doc)
              this.errors.push(error);
            else
              this.doc.errors.push(error);
            break;
          }
          case "doc-end": {
            if (!this.doc) {
              const msg = "Unexpected doc-end without preceding document";
              this.errors.push(new errors.YAMLParseError(getErrorPos(token), "UNEXPECTED_TOKEN", msg));
              break;
            }
            this.doc.directives.docEnd = true;
            const end = resolveEnd.resolveEnd(token.end, token.offset + token.source.length, this.doc.options.strict, this.onError);
            this.decorate(this.doc, true);
            if (end.comment) {
              const dc = this.doc.comment;
              this.doc.comment = dc ? `${dc}
${end.comment}` : end.comment;
            }
            this.doc.range[2] = end.offset;
            break;
          }
          default:
            this.errors.push(new errors.YAMLParseError(getErrorPos(token), "UNEXPECTED_TOKEN", `Unsupported token ${token.type}`));
        }
      }
      /**
       * Call at end of input to yield any remaining document.
       *
       * @param forceDoc - If the stream contains no document, still emit a final document including any comments and directives that would be applied to a subsequent document.
       * @param endOffset - Should be set if `forceDoc` is also set, to set the document range end and to indicate errors correctly.
       */
      *end(forceDoc = false, endOffset = -1) {
        if (this.doc) {
          this.decorate(this.doc, true);
          yield this.doc;
          this.doc = null;
        } else if (forceDoc) {
          const opts = Object.assign({ _directives: this.directives }, this.options);
          const doc = new Document2.Document(void 0, opts);
          if (this.atDirectives)
            this.onError(endOffset, "MISSING_CHAR", "Missing directives-end indicator line");
          doc.range = [0, endOffset, endOffset];
          this.decorate(doc, false);
          yield doc;
        }
      }
    };
    exports.Composer = Composer;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/parse/cst-scalar.js
var require_cst_scalar = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/parse/cst-scalar.js"(exports) {
    "use strict";
    var resolveBlockScalar = require_resolve_block_scalar();
    var resolveFlowScalar = require_resolve_flow_scalar();
    var errors = require_errors();
    var stringifyString = require_stringifyString();
    function resolveAsScalar(token, strict = true, onError) {
      if (token) {
        const _onError = (pos, code, message) => {
          const offset = typeof pos === "number" ? pos : Array.isArray(pos) ? pos[0] : pos.offset;
          if (onError)
            onError(offset, code, message);
          else
            throw new errors.YAMLParseError([offset, offset + 1], code, message);
        };
        switch (token.type) {
          case "scalar":
          case "single-quoted-scalar":
          case "double-quoted-scalar":
            return resolveFlowScalar.resolveFlowScalar(token, strict, _onError);
          case "block-scalar":
            return resolveBlockScalar.resolveBlockScalar({ options: { strict } }, token, _onError);
        }
      }
      return null;
    }
    function createScalarToken(value, context) {
      const { implicitKey = false, indent, inFlow = false, offset = -1, type = "PLAIN" } = context;
      const source = stringifyString.stringifyString({ type, value }, {
        implicitKey,
        indent: indent > 0 ? " ".repeat(indent) : "",
        inFlow,
        options: { blockQuote: true, lineWidth: -1 }
      });
      const end = context.end ?? [
        { type: "newline", offset: -1, indent, source: "\n" }
      ];
      switch (source[0]) {
        case "|":
        case ">": {
          const he = source.indexOf("\n");
          const head = source.substring(0, he);
          const body = source.substring(he + 1) + "\n";
          const props = [
            { type: "block-scalar-header", offset, indent, source: head }
          ];
          if (!addEndtoBlockProps(props, end))
            props.push({ type: "newline", offset: -1, indent, source: "\n" });
          return { type: "block-scalar", offset, indent, props, source: body };
        }
        case '"':
          return { type: "double-quoted-scalar", offset, indent, source, end };
        case "'":
          return { type: "single-quoted-scalar", offset, indent, source, end };
        default:
          return { type: "scalar", offset, indent, source, end };
      }
    }
    function setScalarValue(token, value, context = {}) {
      let { afterKey = false, implicitKey = false, inFlow = false, type } = context;
      let indent = "indent" in token ? token.indent : null;
      if (afterKey && typeof indent === "number")
        indent += 2;
      if (!type)
        switch (token.type) {
          case "single-quoted-scalar":
            type = "QUOTE_SINGLE";
            break;
          case "double-quoted-scalar":
            type = "QUOTE_DOUBLE";
            break;
          case "block-scalar": {
            const header = token.props[0];
            if (header.type !== "block-scalar-header")
              throw new Error("Invalid block scalar header");
            type = header.source[0] === ">" ? "BLOCK_FOLDED" : "BLOCK_LITERAL";
            break;
          }
          default:
            type = "PLAIN";
        }
      const source = stringifyString.stringifyString({ type, value }, {
        implicitKey: implicitKey || indent === null,
        indent: indent !== null && indent > 0 ? " ".repeat(indent) : "",
        inFlow,
        options: { blockQuote: true, lineWidth: -1 }
      });
      switch (source[0]) {
        case "|":
        case ">":
          setBlockScalarValue(token, source);
          break;
        case '"':
          setFlowScalarValue(token, source, "double-quoted-scalar");
          break;
        case "'":
          setFlowScalarValue(token, source, "single-quoted-scalar");
          break;
        default:
          setFlowScalarValue(token, source, "scalar");
      }
    }
    function setBlockScalarValue(token, source) {
      const he = source.indexOf("\n");
      const head = source.substring(0, he);
      const body = source.substring(he + 1) + "\n";
      if (token.type === "block-scalar") {
        const header = token.props[0];
        if (header.type !== "block-scalar-header")
          throw new Error("Invalid block scalar header");
        header.source = head;
        token.source = body;
      } else {
        const { offset } = token;
        const indent = "indent" in token ? token.indent : -1;
        const props = [
          { type: "block-scalar-header", offset, indent, source: head }
        ];
        if (!addEndtoBlockProps(props, "end" in token ? token.end : void 0))
          props.push({ type: "newline", offset: -1, indent, source: "\n" });
        for (const key of Object.keys(token))
          if (key !== "type" && key !== "offset")
            delete token[key];
        Object.assign(token, { type: "block-scalar", indent, props, source: body });
      }
    }
    function addEndtoBlockProps(props, end) {
      if (end)
        for (const st of end)
          switch (st.type) {
            case "space":
            case "comment":
              props.push(st);
              break;
            case "newline":
              props.push(st);
              return true;
          }
      return false;
    }
    function setFlowScalarValue(token, source, type) {
      switch (token.type) {
        case "scalar":
        case "double-quoted-scalar":
        case "single-quoted-scalar":
          token.type = type;
          token.source = source;
          break;
        case "block-scalar": {
          const end = token.props.slice(1);
          let oa = source.length;
          if (token.props[0].type === "block-scalar-header")
            oa -= token.props[0].source.length;
          for (const tok of end)
            tok.offset += oa;
          delete token.props;
          Object.assign(token, { type, source, end });
          break;
        }
        case "block-map":
        case "block-seq": {
          const offset = token.offset + source.length;
          const nl = { type: "newline", offset, indent: token.indent, source: "\n" };
          delete token.items;
          Object.assign(token, { type, source, end: [nl] });
          break;
        }
        default: {
          const indent = "indent" in token ? token.indent : -1;
          const end = "end" in token && Array.isArray(token.end) ? token.end.filter((st) => st.type === "space" || st.type === "comment" || st.type === "newline") : [];
          for (const key of Object.keys(token))
            if (key !== "type" && key !== "offset")
              delete token[key];
          Object.assign(token, { type, indent, source, end });
        }
      }
    }
    exports.createScalarToken = createScalarToken;
    exports.resolveAsScalar = resolveAsScalar;
    exports.setScalarValue = setScalarValue;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/parse/cst-stringify.js
var require_cst_stringify = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/parse/cst-stringify.js"(exports) {
    "use strict";
    var stringify2 = (cst) => "type" in cst ? stringifyToken(cst) : stringifyItem(cst);
    function stringifyToken(token) {
      switch (token.type) {
        case "block-scalar": {
          let res = "";
          for (const tok of token.props)
            res += stringifyToken(tok);
          return res + token.source;
        }
        case "block-map":
        case "block-seq": {
          let res = "";
          for (const item of token.items)
            res += stringifyItem(item);
          return res;
        }
        case "flow-collection": {
          let res = token.start.source;
          for (const item of token.items)
            res += stringifyItem(item);
          for (const st of token.end)
            res += st.source;
          return res;
        }
        case "document": {
          let res = stringifyItem(token);
          if (token.end)
            for (const st of token.end)
              res += st.source;
          return res;
        }
        default: {
          let res = token.source;
          if ("end" in token && token.end)
            for (const st of token.end)
              res += st.source;
          return res;
        }
      }
    }
    function stringifyItem({ start, key, sep, value }) {
      let res = "";
      for (const st of start)
        res += st.source;
      if (key)
        res += stringifyToken(key);
      if (sep)
        for (const st of sep)
          res += st.source;
      if (value)
        res += stringifyToken(value);
      return res;
    }
    exports.stringify = stringify2;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/parse/cst-visit.js
var require_cst_visit = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/parse/cst-visit.js"(exports) {
    "use strict";
    var BREAK2 = /* @__PURE__ */ Symbol("break visit");
    var SKIP = /* @__PURE__ */ Symbol("skip children");
    var REMOVE = /* @__PURE__ */ Symbol("remove item");
    function visit(cst, visitor) {
      if ("type" in cst && cst.type === "document")
        cst = { start: cst.start, value: cst.value };
      _visit(Object.freeze([]), cst, visitor);
    }
    visit.BREAK = BREAK2;
    visit.SKIP = SKIP;
    visit.REMOVE = REMOVE;
    visit.itemAtPath = (cst, path) => {
      let item = cst;
      for (const [field, index] of path) {
        const tok = item?.[field];
        if (tok && "items" in tok) {
          item = tok.items[index];
        } else
          return void 0;
      }
      return item;
    };
    visit.parentCollection = (cst, path) => {
      const parent = visit.itemAtPath(cst, path.slice(0, -1));
      const field = path[path.length - 1][0];
      const coll = parent?.[field];
      if (coll && "items" in coll)
        return coll;
      throw new Error("Parent collection not found");
    };
    function _visit(path, item, visitor) {
      let ctrl = visitor(item, path);
      if (typeof ctrl === "symbol")
        return ctrl;
      for (const field of ["key", "value"]) {
        const token = item[field];
        if (token && "items" in token) {
          for (let i = 0; i < token.items.length; ++i) {
            const ci = _visit(Object.freeze(path.concat([[field, i]])), token.items[i], visitor);
            if (typeof ci === "number")
              i = ci - 1;
            else if (ci === BREAK2)
              return BREAK2;
            else if (ci === REMOVE) {
              token.items.splice(i, 1);
              i -= 1;
            }
          }
          if (typeof ctrl === "function" && field === "key")
            ctrl = ctrl(item, path);
        }
      }
      return typeof ctrl === "function" ? ctrl(item, path) : ctrl;
    }
    exports.visit = visit;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/parse/cst.js
var require_cst = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/parse/cst.js"(exports) {
    "use strict";
    var cstScalar = require_cst_scalar();
    var cstStringify = require_cst_stringify();
    var cstVisit = require_cst_visit();
    var BOM = "\uFEFF";
    var DOCUMENT = "";
    var FLOW_END = "";
    var SCALAR = "";
    var isCollection = (token) => !!token && "items" in token;
    var isScalar = (token) => !!token && (token.type === "scalar" || token.type === "single-quoted-scalar" || token.type === "double-quoted-scalar" || token.type === "block-scalar");
    function prettyToken(token) {
      switch (token) {
        case BOM:
          return "<BOM>";
        case DOCUMENT:
          return "<DOC>";
        case FLOW_END:
          return "<FLOW_END>";
        case SCALAR:
          return "<SCALAR>";
        default:
          return JSON.stringify(token);
      }
    }
    function tokenType(source) {
      switch (source) {
        case BOM:
          return "byte-order-mark";
        case DOCUMENT:
          return "doc-mode";
        case FLOW_END:
          return "flow-error-end";
        case SCALAR:
          return "scalar";
        case "---":
          return "doc-start";
        case "...":
          return "doc-end";
        case "":
        case "\n":
        case "\r\n":
          return "newline";
        case "-":
          return "seq-item-ind";
        case "?":
          return "explicit-key-ind";
        case ":":
          return "map-value-ind";
        case "{":
          return "flow-map-start";
        case "}":
          return "flow-map-end";
        case "[":
          return "flow-seq-start";
        case "]":
          return "flow-seq-end";
        case ",":
          return "comma";
      }
      switch (source[0]) {
        case " ":
        case "	":
          return "space";
        case "#":
          return "comment";
        case "%":
          return "directive-line";
        case "*":
          return "alias";
        case "&":
          return "anchor";
        case "!":
          return "tag";
        case "'":
          return "single-quoted-scalar";
        case '"':
          return "double-quoted-scalar";
        case "|":
        case ">":
          return "block-scalar-header";
      }
      return null;
    }
    exports.createScalarToken = cstScalar.createScalarToken;
    exports.resolveAsScalar = cstScalar.resolveAsScalar;
    exports.setScalarValue = cstScalar.setScalarValue;
    exports.stringify = cstStringify.stringify;
    exports.visit = cstVisit.visit;
    exports.BOM = BOM;
    exports.DOCUMENT = DOCUMENT;
    exports.FLOW_END = FLOW_END;
    exports.SCALAR = SCALAR;
    exports.isCollection = isCollection;
    exports.isScalar = isScalar;
    exports.prettyToken = prettyToken;
    exports.tokenType = tokenType;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/parse/lexer.js
var require_lexer = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/parse/lexer.js"(exports) {
    "use strict";
    var cst = require_cst();
    function isEmpty(ch) {
      switch (ch) {
        case void 0:
        case " ":
        case "\n":
        case "\r":
        case "	":
          return true;
        default:
          return false;
      }
    }
    var hexDigits = new Set("0123456789ABCDEFabcdef");
    var tagChars = new Set("0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-#;/?:@&=+$_.!~*'()");
    var flowIndicatorChars = new Set(",[]{}");
    var invalidAnchorChars = new Set(" ,[]{}\n\r	");
    var isNotAnchorChar = (ch) => !ch || invalidAnchorChars.has(ch);
    var Lexer = class {
      constructor() {
        this.atEnd = false;
        this.blockScalarIndent = -1;
        this.blockScalarKeep = false;
        this.buffer = "";
        this.flowKey = false;
        this.flowLevel = 0;
        this.indentNext = 0;
        this.indentValue = 0;
        this.lineEndPos = null;
        this.next = null;
        this.pos = 0;
      }
      /**
       * Generate YAML tokens from the `source` string. If `incomplete`,
       * a part of the last line may be left as a buffer for the next call.
       *
       * @returns A generator of lexical tokens
       */
      *lex(source, incomplete = false) {
        if (source) {
          if (typeof source !== "string")
            throw TypeError("source is not a string");
          this.buffer = this.buffer ? this.buffer + source : source;
          this.lineEndPos = null;
        }
        this.atEnd = !incomplete;
        let next = this.next ?? "stream";
        while (next && (incomplete || this.hasChars(1)))
          next = yield* this.parseNext(next);
      }
      atLineEnd() {
        let i = this.pos;
        let ch = this.buffer[i];
        while (ch === " " || ch === "	")
          ch = this.buffer[++i];
        if (!ch || ch === "#" || ch === "\n")
          return true;
        if (ch === "\r")
          return this.buffer[i + 1] === "\n";
        return false;
      }
      charAt(n) {
        return this.buffer[this.pos + n];
      }
      continueScalar(offset) {
        let ch = this.buffer[offset];
        if (this.indentNext > 0) {
          let indent = 0;
          while (ch === " ")
            ch = this.buffer[++indent + offset];
          if (ch === "\r") {
            const next = this.buffer[indent + offset + 1];
            if (next === "\n" || !next && !this.atEnd)
              return offset + indent + 1;
          }
          return ch === "\n" || indent >= this.indentNext || !ch && !this.atEnd ? offset + indent : -1;
        }
        if (ch === "-" || ch === ".") {
          const dt = this.buffer.substr(offset, 3);
          if ((dt === "---" || dt === "...") && isEmpty(this.buffer[offset + 3]))
            return -1;
        }
        return offset;
      }
      getLine() {
        let end = this.lineEndPos;
        if (typeof end !== "number" || end !== -1 && end < this.pos) {
          end = this.buffer.indexOf("\n", this.pos);
          this.lineEndPos = end;
        }
        if (end === -1)
          return this.atEnd ? this.buffer.substring(this.pos) : null;
        if (this.buffer[end - 1] === "\r")
          end -= 1;
        return this.buffer.substring(this.pos, end);
      }
      hasChars(n) {
        return this.pos + n <= this.buffer.length;
      }
      setNext(state) {
        this.buffer = this.buffer.substring(this.pos);
        this.pos = 0;
        this.lineEndPos = null;
        this.next = state;
        return null;
      }
      peek(n) {
        return this.buffer.substr(this.pos, n);
      }
      *parseNext(next) {
        switch (next) {
          case "stream":
            return yield* this.parseStream();
          case "line-start":
            return yield* this.parseLineStart();
          case "block-start":
            return yield* this.parseBlockStart();
          case "doc":
            return yield* this.parseDocument();
          case "flow":
            return yield* this.parseFlowCollection();
          case "quoted-scalar":
            return yield* this.parseQuotedScalar();
          case "block-scalar":
            return yield* this.parseBlockScalar();
          case "plain-scalar":
            return yield* this.parsePlainScalar();
        }
      }
      *parseStream() {
        let line = this.getLine();
        if (line === null)
          return this.setNext("stream");
        if (line[0] === cst.BOM) {
          yield* this.pushCount(1);
          line = line.substring(1);
        }
        if (line[0] === "%") {
          let dirEnd = line.length;
          let cs = line.indexOf("#");
          while (cs !== -1) {
            const ch = line[cs - 1];
            if (ch === " " || ch === "	") {
              dirEnd = cs - 1;
              break;
            } else {
              cs = line.indexOf("#", cs + 1);
            }
          }
          while (true) {
            const ch = line[dirEnd - 1];
            if (ch === " " || ch === "	")
              dirEnd -= 1;
            else
              break;
          }
          const n = (yield* this.pushCount(dirEnd)) + (yield* this.pushSpaces(true));
          yield* this.pushCount(line.length - n);
          this.pushNewline();
          return "stream";
        }
        if (this.atLineEnd()) {
          const sp = yield* this.pushSpaces(true);
          yield* this.pushCount(line.length - sp);
          yield* this.pushNewline();
          return "stream";
        }
        yield cst.DOCUMENT;
        return yield* this.parseLineStart();
      }
      *parseLineStart() {
        const ch = this.charAt(0);
        if (!ch && !this.atEnd)
          return this.setNext("line-start");
        if (ch === "-" || ch === ".") {
          if (!this.atEnd && !this.hasChars(4))
            return this.setNext("line-start");
          const s = this.peek(3);
          if ((s === "---" || s === "...") && isEmpty(this.charAt(3))) {
            yield* this.pushCount(3);
            this.indentValue = 0;
            this.indentNext = 0;
            return s === "---" ? "doc" : "stream";
          }
        }
        this.indentValue = yield* this.pushSpaces(false);
        if (this.indentNext > this.indentValue && !isEmpty(this.charAt(1)))
          this.indentNext = this.indentValue;
        return yield* this.parseBlockStart();
      }
      *parseBlockStart() {
        const [ch0, ch1] = this.peek(2);
        if (!ch1 && !this.atEnd)
          return this.setNext("block-start");
        if ((ch0 === "-" || ch0 === "?" || ch0 === ":") && isEmpty(ch1)) {
          const n = (yield* this.pushCount(1)) + (yield* this.pushSpaces(true));
          this.indentNext = this.indentValue + 1;
          this.indentValue += n;
          return "block-start";
        }
        return "doc";
      }
      *parseDocument() {
        yield* this.pushSpaces(true);
        const line = this.getLine();
        if (line === null)
          return this.setNext("doc");
        let n = yield* this.pushIndicators();
        switch (line[n]) {
          case "#":
            yield* this.pushCount(line.length - n);
          // fallthrough
          case void 0:
            yield* this.pushNewline();
            return yield* this.parseLineStart();
          case "{":
          case "[":
            yield* this.pushCount(1);
            this.flowKey = false;
            this.flowLevel = 1;
            return "flow";
          case "}":
          case "]":
            yield* this.pushCount(1);
            return "doc";
          case "*":
            yield* this.pushUntil(isNotAnchorChar);
            return "doc";
          case '"':
          case "'":
            return yield* this.parseQuotedScalar();
          case "|":
          case ">":
            n += yield* this.parseBlockScalarHeader();
            n += yield* this.pushSpaces(true);
            yield* this.pushCount(line.length - n);
            yield* this.pushNewline();
            return yield* this.parseBlockScalar();
          default:
            return yield* this.parsePlainScalar();
        }
      }
      *parseFlowCollection() {
        let nl, sp;
        let indent = -1;
        do {
          nl = yield* this.pushNewline();
          if (nl > 0) {
            sp = yield* this.pushSpaces(false);
            this.indentValue = indent = sp;
          } else {
            sp = 0;
          }
          sp += yield* this.pushSpaces(true);
        } while (nl + sp > 0);
        const line = this.getLine();
        if (line === null)
          return this.setNext("flow");
        if (indent !== -1 && indent < this.indentNext && line[0] !== "#" || indent === 0 && (line.startsWith("---") || line.startsWith("...")) && isEmpty(line[3])) {
          const atFlowEndMarker = indent === this.indentNext - 1 && this.flowLevel === 1 && (line[0] === "]" || line[0] === "}");
          if (!atFlowEndMarker) {
            this.flowLevel = 0;
            yield cst.FLOW_END;
            return yield* this.parseLineStart();
          }
        }
        let n = 0;
        while (line[n] === ",") {
          n += yield* this.pushCount(1);
          n += yield* this.pushSpaces(true);
          this.flowKey = false;
        }
        n += yield* this.pushIndicators();
        switch (line[n]) {
          case void 0:
            return "flow";
          case "#":
            yield* this.pushCount(line.length - n);
            return "flow";
          case "{":
          case "[":
            yield* this.pushCount(1);
            this.flowKey = false;
            this.flowLevel += 1;
            return "flow";
          case "}":
          case "]":
            yield* this.pushCount(1);
            this.flowKey = true;
            this.flowLevel -= 1;
            return this.flowLevel ? "flow" : "doc";
          case "*":
            yield* this.pushUntil(isNotAnchorChar);
            return "flow";
          case '"':
          case "'":
            this.flowKey = true;
            return yield* this.parseQuotedScalar();
          case ":": {
            const next = this.charAt(1);
            if (this.flowKey || isEmpty(next) || next === ",") {
              this.flowKey = false;
              yield* this.pushCount(1);
              yield* this.pushSpaces(true);
              return "flow";
            }
          }
          // fallthrough
          default:
            this.flowKey = false;
            return yield* this.parsePlainScalar();
        }
      }
      *parseQuotedScalar() {
        const quote = this.charAt(0);
        let end = this.buffer.indexOf(quote, this.pos + 1);
        if (quote === "'") {
          while (end !== -1 && this.buffer[end + 1] === "'")
            end = this.buffer.indexOf("'", end + 2);
        } else {
          while (end !== -1) {
            let n = 0;
            while (this.buffer[end - 1 - n] === "\\")
              n += 1;
            if (n % 2 === 0)
              break;
            end = this.buffer.indexOf('"', end + 1);
          }
        }
        const qb = this.buffer.substring(0, end);
        let nl = qb.indexOf("\n", this.pos);
        if (nl !== -1) {
          while (nl !== -1) {
            const cs = this.continueScalar(nl + 1);
            if (cs === -1)
              break;
            nl = qb.indexOf("\n", cs);
          }
          if (nl !== -1) {
            end = nl - (qb[nl - 1] === "\r" ? 2 : 1);
          }
        }
        if (end === -1) {
          if (!this.atEnd)
            return this.setNext("quoted-scalar");
          end = this.buffer.length;
        }
        yield* this.pushToIndex(end + 1, false);
        return this.flowLevel ? "flow" : "doc";
      }
      *parseBlockScalarHeader() {
        this.blockScalarIndent = -1;
        this.blockScalarKeep = false;
        let i = this.pos;
        while (true) {
          const ch = this.buffer[++i];
          if (ch === "+")
            this.blockScalarKeep = true;
          else if (ch > "0" && ch <= "9")
            this.blockScalarIndent = Number(ch) - 1;
          else if (ch !== "-")
            break;
        }
        return yield* this.pushUntil((ch) => isEmpty(ch) || ch === "#");
      }
      *parseBlockScalar() {
        let nl = this.pos - 1;
        let indent = 0;
        let ch;
        loop: for (let i2 = this.pos; ch = this.buffer[i2]; ++i2) {
          switch (ch) {
            case " ":
              indent += 1;
              break;
            case "\n":
              nl = i2;
              indent = 0;
              break;
            case "\r": {
              const next = this.buffer[i2 + 1];
              if (!next && !this.atEnd)
                return this.setNext("block-scalar");
              if (next === "\n")
                break;
            }
            // fallthrough
            default:
              break loop;
          }
        }
        if (!ch && !this.atEnd)
          return this.setNext("block-scalar");
        if (indent >= this.indentNext) {
          if (this.blockScalarIndent === -1)
            this.indentNext = indent;
          else {
            this.indentNext = this.blockScalarIndent + (this.indentNext === 0 ? 1 : this.indentNext);
          }
          do {
            const cs = this.continueScalar(nl + 1);
            if (cs === -1)
              break;
            nl = this.buffer.indexOf("\n", cs);
          } while (nl !== -1);
          if (nl === -1) {
            if (!this.atEnd)
              return this.setNext("block-scalar");
            nl = this.buffer.length;
          }
        }
        let i = nl + 1;
        ch = this.buffer[i];
        while (ch === " ")
          ch = this.buffer[++i];
        if (ch === "	") {
          while (ch === "	" || ch === " " || ch === "\r" || ch === "\n")
            ch = this.buffer[++i];
          nl = i - 1;
        } else if (!this.blockScalarKeep) {
          do {
            let i2 = nl - 1;
            let ch2 = this.buffer[i2];
            if (ch2 === "\r")
              ch2 = this.buffer[--i2];
            const lastChar = i2;
            while (ch2 === " ")
              ch2 = this.buffer[--i2];
            if (ch2 === "\n" && i2 >= this.pos && i2 + 1 + indent > lastChar)
              nl = i2;
            else
              break;
          } while (true);
        }
        yield cst.SCALAR;
        yield* this.pushToIndex(nl + 1, true);
        return yield* this.parseLineStart();
      }
      *parsePlainScalar() {
        const inFlow = this.flowLevel > 0;
        let end = this.pos - 1;
        let i = this.pos - 1;
        let ch;
        while (ch = this.buffer[++i]) {
          if (ch === ":") {
            const next = this.buffer[i + 1];
            if (isEmpty(next) || inFlow && flowIndicatorChars.has(next))
              break;
            end = i;
          } else if (isEmpty(ch)) {
            let next = this.buffer[i + 1];
            if (ch === "\r") {
              if (next === "\n") {
                i += 1;
                ch = "\n";
                next = this.buffer[i + 1];
              } else
                end = i;
            }
            if (next === "#" || inFlow && flowIndicatorChars.has(next))
              break;
            if (ch === "\n") {
              const cs = this.continueScalar(i + 1);
              if (cs === -1)
                break;
              i = Math.max(i, cs - 2);
            }
          } else {
            if (inFlow && flowIndicatorChars.has(ch))
              break;
            end = i;
          }
        }
        if (!ch && !this.atEnd)
          return this.setNext("plain-scalar");
        yield cst.SCALAR;
        yield* this.pushToIndex(end + 1, true);
        return inFlow ? "flow" : "doc";
      }
      *pushCount(n) {
        if (n > 0) {
          yield this.buffer.substr(this.pos, n);
          this.pos += n;
          return n;
        }
        return 0;
      }
      *pushToIndex(i, allowEmpty) {
        const s = this.buffer.slice(this.pos, i);
        if (s) {
          yield s;
          this.pos += s.length;
          return s.length;
        } else if (allowEmpty)
          yield "";
        return 0;
      }
      *pushIndicators() {
        let n = 0;
        loop: while (true) {
          switch (this.charAt(0)) {
            case "!":
              n += yield* this.pushTag();
              n += yield* this.pushSpaces(true);
              continue loop;
            case "&":
              n += yield* this.pushUntil(isNotAnchorChar);
              n += yield* this.pushSpaces(true);
              continue loop;
            case "-":
            // this is an error
            case "?":
            // this is an error outside flow collections
            case ":": {
              const inFlow = this.flowLevel > 0;
              const ch1 = this.charAt(1);
              if (isEmpty(ch1) || inFlow && flowIndicatorChars.has(ch1)) {
                if (!inFlow)
                  this.indentNext = this.indentValue + 1;
                else if (this.flowKey)
                  this.flowKey = false;
                n += yield* this.pushCount(1);
                n += yield* this.pushSpaces(true);
                continue loop;
              }
            }
          }
          break loop;
        }
        return n;
      }
      *pushTag() {
        if (this.charAt(1) === "<") {
          let i = this.pos + 2;
          let ch = this.buffer[i];
          while (!isEmpty(ch) && ch !== ">")
            ch = this.buffer[++i];
          return yield* this.pushToIndex(ch === ">" ? i + 1 : i, false);
        } else {
          let i = this.pos + 1;
          let ch = this.buffer[i];
          while (ch) {
            if (tagChars.has(ch))
              ch = this.buffer[++i];
            else if (ch === "%" && hexDigits.has(this.buffer[i + 1]) && hexDigits.has(this.buffer[i + 2])) {
              ch = this.buffer[i += 3];
            } else
              break;
          }
          return yield* this.pushToIndex(i, false);
        }
      }
      *pushNewline() {
        const ch = this.buffer[this.pos];
        if (ch === "\n")
          return yield* this.pushCount(1);
        else if (ch === "\r" && this.charAt(1) === "\n")
          return yield* this.pushCount(2);
        else
          return 0;
      }
      *pushSpaces(allowTabs) {
        let i = this.pos - 1;
        let ch;
        do {
          ch = this.buffer[++i];
        } while (ch === " " || allowTabs && ch === "	");
        const n = i - this.pos;
        if (n > 0) {
          yield this.buffer.substr(this.pos, n);
          this.pos = i;
        }
        return n;
      }
      *pushUntil(test) {
        let i = this.pos;
        let ch = this.buffer[i];
        while (!test(ch))
          ch = this.buffer[++i];
        return yield* this.pushToIndex(i, false);
      }
    };
    exports.Lexer = Lexer;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/parse/line-counter.js
var require_line_counter = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/parse/line-counter.js"(exports) {
    "use strict";
    var LineCounter = class {
      constructor() {
        this.lineStarts = [];
        this.addNewLine = (offset) => this.lineStarts.push(offset);
        this.linePos = (offset) => {
          let low = 0;
          let high = this.lineStarts.length;
          while (low < high) {
            const mid = low + high >> 1;
            if (this.lineStarts[mid] < offset)
              low = mid + 1;
            else
              high = mid;
          }
          if (this.lineStarts[low] === offset)
            return { line: low + 1, col: 1 };
          if (low === 0)
            return { line: 0, col: offset };
          const start = this.lineStarts[low - 1];
          return { line: low, col: offset - start + 1 };
        };
      }
    };
    exports.LineCounter = LineCounter;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/parse/parser.js
var require_parser = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/parse/parser.js"(exports) {
    "use strict";
    var node_process = __require("process");
    var cst = require_cst();
    var lexer = require_lexer();
    function includesToken(list2, type) {
      for (let i = 0; i < list2.length; ++i)
        if (list2[i].type === type)
          return true;
      return false;
    }
    function findNonEmptyIndex(list2) {
      for (let i = 0; i < list2.length; ++i) {
        switch (list2[i].type) {
          case "space":
          case "comment":
          case "newline":
            break;
          default:
            return i;
        }
      }
      return -1;
    }
    function isFlowToken(token) {
      switch (token?.type) {
        case "alias":
        case "scalar":
        case "single-quoted-scalar":
        case "double-quoted-scalar":
        case "flow-collection":
          return true;
        default:
          return false;
      }
    }
    function getPrevProps(parent) {
      switch (parent.type) {
        case "document":
          return parent.start;
        case "block-map": {
          const it = parent.items[parent.items.length - 1];
          return it.sep ?? it.start;
        }
        case "block-seq":
          return parent.items[parent.items.length - 1].start;
        /* istanbul ignore next should not happen */
        default:
          return [];
      }
    }
    function getFirstKeyStartProps(prev) {
      if (prev.length === 0)
        return [];
      let i = prev.length;
      loop: while (--i >= 0) {
        switch (prev[i].type) {
          case "doc-start":
          case "explicit-key-ind":
          case "map-value-ind":
          case "seq-item-ind":
          case "newline":
            break loop;
        }
      }
      while (prev[++i]?.type === "space") {
      }
      return prev.splice(i, prev.length);
    }
    function arrayPushArray(target, source) {
      if (source.length < 1e5)
        Array.prototype.push.apply(target, source);
      else
        for (let i = 0; i < source.length; ++i)
          target.push(source[i]);
    }
    function fixFlowSeqItems(fc) {
      if (fc.start.type === "flow-seq-start") {
        for (const it of fc.items) {
          if (it.sep && !it.value && !includesToken(it.start, "explicit-key-ind") && !includesToken(it.sep, "map-value-ind")) {
            if (it.key)
              it.value = it.key;
            delete it.key;
            if (isFlowToken(it.value)) {
              if (it.value.end)
                arrayPushArray(it.value.end, it.sep);
              else
                it.value.end = it.sep;
            } else
              arrayPushArray(it.start, it.sep);
            delete it.sep;
          }
        }
      }
    }
    var Parser2 = class {
      /**
       * @param onNewLine - If defined, called separately with the start position of
       *   each new line (in `parse()`, including the start of input).
       */
      constructor(onNewLine) {
        this.atNewLine = true;
        this.atScalar = false;
        this.indent = 0;
        this.offset = 0;
        this.onKeyLine = false;
        this.stack = [];
        this.source = "";
        this.type = "";
        this.lexer = new lexer.Lexer();
        this.onNewLine = onNewLine;
      }
      /**
       * Parse `source` as a YAML stream.
       * If `incomplete`, a part of the last line may be left as a buffer for the next call.
       *
       * Errors are not thrown, but yielded as `{ type: 'error', message }` tokens.
       *
       * @returns A generator of tokens representing each directive, document, and other structure.
       */
      *parse(source, incomplete = false) {
        if (this.onNewLine && this.offset === 0)
          this.onNewLine(0);
        for (const lexeme of this.lexer.lex(source, incomplete))
          yield* this.next(lexeme);
        if (!incomplete)
          yield* this.end();
      }
      /**
       * Advance the parser by the `source` of one lexical token.
       */
      *next(source) {
        this.source = source;
        if (node_process.env.LOG_TOKENS)
          console.log("|", cst.prettyToken(source));
        if (this.atScalar) {
          this.atScalar = false;
          yield* this.step();
          this.offset += source.length;
          return;
        }
        const type = cst.tokenType(source);
        if (!type) {
          const message = `Not a YAML token: ${source}`;
          yield* this.pop({ type: "error", offset: this.offset, message, source });
          this.offset += source.length;
        } else if (type === "scalar") {
          this.atNewLine = false;
          this.atScalar = true;
          this.type = "scalar";
        } else {
          this.type = type;
          yield* this.step();
          switch (type) {
            case "newline":
              this.atNewLine = true;
              this.indent = 0;
              if (this.onNewLine)
                this.onNewLine(this.offset + source.length);
              break;
            case "space":
              if (this.atNewLine && source[0] === " ")
                this.indent += source.length;
              break;
            case "explicit-key-ind":
            case "map-value-ind":
            case "seq-item-ind":
              if (this.atNewLine)
                this.indent += source.length;
              break;
            case "doc-mode":
            case "flow-error-end":
              return;
            default:
              this.atNewLine = false;
          }
          this.offset += source.length;
        }
      }
      /** Call at end of input to push out any remaining constructions */
      *end() {
        while (this.stack.length > 0)
          yield* this.pop();
      }
      get sourceToken() {
        const st = {
          type: this.type,
          offset: this.offset,
          indent: this.indent,
          source: this.source
        };
        return st;
      }
      *step() {
        const top = this.peek(1);
        if (this.type === "doc-end" && top?.type !== "doc-end") {
          while (this.stack.length > 0)
            yield* this.pop();
          this.stack.push({
            type: "doc-end",
            offset: this.offset,
            source: this.source
          });
          return;
        }
        if (!top)
          return yield* this.stream();
        switch (top.type) {
          case "document":
            return yield* this.document(top);
          case "alias":
          case "scalar":
          case "single-quoted-scalar":
          case "double-quoted-scalar":
            return yield* this.scalar(top);
          case "block-scalar":
            return yield* this.blockScalar(top);
          case "block-map":
            return yield* this.blockMap(top);
          case "block-seq":
            return yield* this.blockSequence(top);
          case "flow-collection":
            return yield* this.flowCollection(top);
          case "doc-end":
            return yield* this.documentEnd(top);
        }
        yield* this.pop();
      }
      peek(n) {
        return this.stack[this.stack.length - n];
      }
      *pop(error) {
        const token = error ?? this.stack.pop();
        if (!token) {
          const message = "Tried to pop an empty stack";
          yield { type: "error", offset: this.offset, source: "", message };
        } else if (this.stack.length === 0) {
          yield token;
        } else {
          const top = this.peek(1);
          if (token.type === "block-scalar") {
            token.indent = "indent" in top ? top.indent : 0;
          } else if (token.type === "flow-collection" && top.type === "document") {
            token.indent = 0;
          }
          if (token.type === "flow-collection")
            fixFlowSeqItems(token);
          switch (top.type) {
            case "document":
              top.value = token;
              break;
            case "block-scalar":
              top.props.push(token);
              break;
            case "block-map": {
              const it = top.items[top.items.length - 1];
              if (it.value) {
                top.items.push({ start: [], key: token, sep: [] });
                this.onKeyLine = true;
                return;
              } else if (it.sep) {
                it.value = token;
              } else {
                Object.assign(it, { key: token, sep: [] });
                this.onKeyLine = !it.explicitKey;
                return;
              }
              break;
            }
            case "block-seq": {
              const it = top.items[top.items.length - 1];
              if (it.value)
                top.items.push({ start: [], value: token });
              else
                it.value = token;
              break;
            }
            case "flow-collection": {
              const it = top.items[top.items.length - 1];
              if (!it || it.value)
                top.items.push({ start: [], key: token, sep: [] });
              else if (it.sep)
                it.value = token;
              else
                Object.assign(it, { key: token, sep: [] });
              return;
            }
            /* istanbul ignore next should not happen */
            default:
              yield* this.pop();
              yield* this.pop(token);
          }
          if ((top.type === "document" || top.type === "block-map" || top.type === "block-seq") && (token.type === "block-map" || token.type === "block-seq")) {
            const last = token.items[token.items.length - 1];
            if (last && !last.sep && !last.value && last.start.length > 0 && findNonEmptyIndex(last.start) === -1 && (token.indent === 0 || last.start.every((st) => st.type !== "comment" || st.indent < token.indent))) {
              if (top.type === "document")
                top.end = last.start;
              else
                top.items.push({ start: last.start });
              token.items.splice(-1, 1);
            }
          }
        }
      }
      *stream() {
        switch (this.type) {
          case "directive-line":
            yield { type: "directive", offset: this.offset, source: this.source };
            return;
          case "byte-order-mark":
          case "space":
          case "comment":
          case "newline":
            yield this.sourceToken;
            return;
          case "doc-mode":
          case "doc-start": {
            const doc = {
              type: "document",
              offset: this.offset,
              start: []
            };
            if (this.type === "doc-start")
              doc.start.push(this.sourceToken);
            this.stack.push(doc);
            return;
          }
        }
        yield {
          type: "error",
          offset: this.offset,
          message: `Unexpected ${this.type} token in YAML stream`,
          source: this.source
        };
      }
      *document(doc) {
        if (doc.value)
          return yield* this.lineEnd(doc);
        switch (this.type) {
          case "doc-start": {
            if (findNonEmptyIndex(doc.start) !== -1) {
              yield* this.pop();
              yield* this.step();
            } else
              doc.start.push(this.sourceToken);
            return;
          }
          case "anchor":
          case "tag":
          case "space":
          case "comment":
          case "newline":
            doc.start.push(this.sourceToken);
            return;
        }
        const bv = this.startBlockValue(doc);
        if (bv)
          this.stack.push(bv);
        else {
          yield {
            type: "error",
            offset: this.offset,
            message: `Unexpected ${this.type} token in YAML document`,
            source: this.source
          };
        }
      }
      *scalar(scalar2) {
        if (this.type === "map-value-ind") {
          const prev = getPrevProps(this.peek(2));
          const start = getFirstKeyStartProps(prev);
          let sep;
          if (scalar2.end) {
            sep = scalar2.end;
            sep.push(this.sourceToken);
            delete scalar2.end;
          } else
            sep = [this.sourceToken];
          const map2 = {
            type: "block-map",
            offset: scalar2.offset,
            indent: scalar2.indent,
            items: [{ start, key: scalar2, sep }]
          };
          this.onKeyLine = true;
          this.stack[this.stack.length - 1] = map2;
        } else
          yield* this.lineEnd(scalar2);
      }
      *blockScalar(scalar2) {
        switch (this.type) {
          case "space":
          case "comment":
          case "newline":
            scalar2.props.push(this.sourceToken);
            return;
          case "scalar":
            scalar2.source = this.source;
            this.atNewLine = true;
            this.indent = 0;
            if (this.onNewLine) {
              let nl = this.source.indexOf("\n") + 1;
              while (nl !== 0) {
                this.onNewLine(this.offset + nl);
                nl = this.source.indexOf("\n", nl) + 1;
              }
            }
            yield* this.pop();
            break;
          /* istanbul ignore next should not happen */
          default:
            yield* this.pop();
            yield* this.step();
        }
      }
      *blockMap(map2) {
        const it = map2.items[map2.items.length - 1];
        switch (this.type) {
          case "newline":
            this.onKeyLine = false;
            if (it.value) {
              const end = "end" in it.value ? it.value.end : void 0;
              const last = Array.isArray(end) ? end[end.length - 1] : void 0;
              if (last?.type === "comment")
                end?.push(this.sourceToken);
              else
                map2.items.push({ start: [this.sourceToken] });
            } else if (it.sep) {
              it.sep.push(this.sourceToken);
            } else {
              it.start.push(this.sourceToken);
            }
            return;
          case "space":
          case "comment":
            if (it.value) {
              map2.items.push({ start: [this.sourceToken] });
            } else if (it.sep) {
              it.sep.push(this.sourceToken);
            } else {
              if (this.atIndentedComment(it.start, map2.indent)) {
                const prev = map2.items[map2.items.length - 2];
                const end = prev?.value?.end;
                if (Array.isArray(end)) {
                  arrayPushArray(end, it.start);
                  end.push(this.sourceToken);
                  map2.items.pop();
                  return;
                }
              }
              it.start.push(this.sourceToken);
            }
            return;
        }
        if (this.indent >= map2.indent) {
          const atMapIndent = !this.onKeyLine && this.indent === map2.indent;
          const atNextItem = atMapIndent && (it.sep || it.explicitKey) && this.type !== "seq-item-ind";
          let start = [];
          if (atNextItem && it.sep && !it.value) {
            const nl = [];
            for (let i = 0; i < it.sep.length; ++i) {
              const st = it.sep[i];
              switch (st.type) {
                case "newline":
                  nl.push(i);
                  break;
                case "space":
                  break;
                case "comment":
                  if (st.indent > map2.indent)
                    nl.length = 0;
                  break;
                default:
                  nl.length = 0;
              }
            }
            if (nl.length >= 2)
              start = it.sep.splice(nl[1]);
          }
          switch (this.type) {
            case "anchor":
            case "tag":
              if (atNextItem || it.value) {
                start.push(this.sourceToken);
                map2.items.push({ start });
                this.onKeyLine = true;
              } else if (it.sep) {
                it.sep.push(this.sourceToken);
              } else {
                it.start.push(this.sourceToken);
              }
              return;
            case "explicit-key-ind":
              if (!it.sep && !it.explicitKey) {
                it.start.push(this.sourceToken);
                it.explicitKey = true;
              } else if (atNextItem || it.value) {
                start.push(this.sourceToken);
                map2.items.push({ start, explicitKey: true });
              } else {
                this.stack.push({
                  type: "block-map",
                  offset: this.offset,
                  indent: this.indent,
                  items: [{ start: [this.sourceToken], explicitKey: true }]
                });
              }
              this.onKeyLine = true;
              return;
            case "map-value-ind":
              if (it.explicitKey) {
                if (!it.sep) {
                  if (includesToken(it.start, "newline")) {
                    Object.assign(it, { key: null, sep: [this.sourceToken] });
                  } else {
                    const start2 = getFirstKeyStartProps(it.start);
                    this.stack.push({
                      type: "block-map",
                      offset: this.offset,
                      indent: this.indent,
                      items: [{ start: start2, key: null, sep: [this.sourceToken] }]
                    });
                  }
                } else if (it.value) {
                  map2.items.push({ start: [], key: null, sep: [this.sourceToken] });
                } else if (includesToken(it.sep, "map-value-ind")) {
                  this.stack.push({
                    type: "block-map",
                    offset: this.offset,
                    indent: this.indent,
                    items: [{ start, key: null, sep: [this.sourceToken] }]
                  });
                } else if (isFlowToken(it.key) && !includesToken(it.sep, "newline")) {
                  const start2 = getFirstKeyStartProps(it.start);
                  const key = it.key;
                  const sep = it.sep;
                  sep.push(this.sourceToken);
                  delete it.key;
                  delete it.sep;
                  this.stack.push({
                    type: "block-map",
                    offset: this.offset,
                    indent: this.indent,
                    items: [{ start: start2, key, sep }]
                  });
                } else if (start.length > 0) {
                  it.sep = it.sep.concat(start, this.sourceToken);
                } else {
                  it.sep.push(this.sourceToken);
                }
              } else {
                if (!it.sep) {
                  Object.assign(it, { key: null, sep: [this.sourceToken] });
                } else if (it.value || atNextItem) {
                  map2.items.push({ start, key: null, sep: [this.sourceToken] });
                } else if (includesToken(it.sep, "map-value-ind")) {
                  this.stack.push({
                    type: "block-map",
                    offset: this.offset,
                    indent: this.indent,
                    items: [{ start: [], key: null, sep: [this.sourceToken] }]
                  });
                } else {
                  it.sep.push(this.sourceToken);
                }
              }
              this.onKeyLine = true;
              return;
            case "alias":
            case "scalar":
            case "single-quoted-scalar":
            case "double-quoted-scalar": {
              const fs = this.flowScalar(this.type);
              if (atNextItem || it.value) {
                map2.items.push({ start, key: fs, sep: [] });
                this.onKeyLine = true;
              } else if (it.sep) {
                this.stack.push(fs);
              } else {
                Object.assign(it, { key: fs, sep: [] });
                this.onKeyLine = true;
              }
              return;
            }
            default: {
              const bv = this.startBlockValue(map2);
              if (bv) {
                if (bv.type === "block-seq") {
                  if (!it.explicitKey && it.sep && !includesToken(it.sep, "newline")) {
                    yield* this.pop({
                      type: "error",
                      offset: this.offset,
                      message: "Unexpected block-seq-ind on same line with key",
                      source: this.source
                    });
                    return;
                  }
                } else if (atMapIndent) {
                  map2.items.push({ start });
                }
                this.stack.push(bv);
                return;
              }
            }
          }
        }
        yield* this.pop();
        yield* this.step();
      }
      *blockSequence(seq) {
        const it = seq.items[seq.items.length - 1];
        switch (this.type) {
          case "newline":
            if (it.value) {
              const end = "end" in it.value ? it.value.end : void 0;
              const last = Array.isArray(end) ? end[end.length - 1] : void 0;
              if (last?.type === "comment")
                end?.push(this.sourceToken);
              else
                seq.items.push({ start: [this.sourceToken] });
            } else
              it.start.push(this.sourceToken);
            return;
          case "space":
          case "comment":
            if (it.value)
              seq.items.push({ start: [this.sourceToken] });
            else {
              if (this.atIndentedComment(it.start, seq.indent)) {
                const prev = seq.items[seq.items.length - 2];
                const end = prev?.value?.end;
                if (Array.isArray(end)) {
                  arrayPushArray(end, it.start);
                  end.push(this.sourceToken);
                  seq.items.pop();
                  return;
                }
              }
              it.start.push(this.sourceToken);
            }
            return;
          case "anchor":
          case "tag":
            if (it.value || this.indent <= seq.indent)
              break;
            it.start.push(this.sourceToken);
            return;
          case "seq-item-ind":
            if (this.indent !== seq.indent)
              break;
            if (it.value || includesToken(it.start, "seq-item-ind"))
              seq.items.push({ start: [this.sourceToken] });
            else
              it.start.push(this.sourceToken);
            return;
        }
        if (this.indent > seq.indent) {
          const bv = this.startBlockValue(seq);
          if (bv) {
            this.stack.push(bv);
            return;
          }
        }
        yield* this.pop();
        yield* this.step();
      }
      *flowCollection(fc) {
        const it = fc.items[fc.items.length - 1];
        if (this.type === "flow-error-end") {
          let top;
          do {
            yield* this.pop();
            top = this.peek(1);
          } while (top?.type === "flow-collection");
        } else if (fc.end.length === 0) {
          switch (this.type) {
            case "comma":
            case "explicit-key-ind":
              if (!it || it.sep)
                fc.items.push({ start: [this.sourceToken] });
              else
                it.start.push(this.sourceToken);
              return;
            case "map-value-ind":
              if (!it || it.value)
                fc.items.push({ start: [], key: null, sep: [this.sourceToken] });
              else if (it.sep)
                it.sep.push(this.sourceToken);
              else
                Object.assign(it, { key: null, sep: [this.sourceToken] });
              return;
            case "space":
            case "comment":
            case "newline":
            case "anchor":
            case "tag":
              if (!it || it.value)
                fc.items.push({ start: [this.sourceToken] });
              else if (it.sep)
                it.sep.push(this.sourceToken);
              else
                it.start.push(this.sourceToken);
              return;
            case "alias":
            case "scalar":
            case "single-quoted-scalar":
            case "double-quoted-scalar": {
              const fs = this.flowScalar(this.type);
              if (!it || it.value)
                fc.items.push({ start: [], key: fs, sep: [] });
              else if (it.sep)
                this.stack.push(fs);
              else
                Object.assign(it, { key: fs, sep: [] });
              return;
            }
            case "flow-map-end":
            case "flow-seq-end":
              fc.end.push(this.sourceToken);
              return;
          }
          const bv = this.startBlockValue(fc);
          if (bv)
            this.stack.push(bv);
          else {
            yield* this.pop();
            yield* this.step();
          }
        } else {
          const parent = this.peek(2);
          if (parent.type === "block-map" && (this.type === "map-value-ind" && parent.indent === fc.indent || this.type === "newline" && !parent.items[parent.items.length - 1].sep)) {
            yield* this.pop();
            yield* this.step();
          } else if (this.type === "map-value-ind" && parent.type !== "flow-collection") {
            const prev = getPrevProps(parent);
            const start = getFirstKeyStartProps(prev);
            fixFlowSeqItems(fc);
            const sep = fc.end.splice(1, fc.end.length);
            sep.push(this.sourceToken);
            const map2 = {
              type: "block-map",
              offset: fc.offset,
              indent: fc.indent,
              items: [{ start, key: fc, sep }]
            };
            this.onKeyLine = true;
            this.stack[this.stack.length - 1] = map2;
          } else {
            yield* this.lineEnd(fc);
          }
        }
      }
      flowScalar(type) {
        if (this.onNewLine) {
          let nl = this.source.indexOf("\n") + 1;
          while (nl !== 0) {
            this.onNewLine(this.offset + nl);
            nl = this.source.indexOf("\n", nl) + 1;
          }
        }
        return {
          type,
          offset: this.offset,
          indent: this.indent,
          source: this.source
        };
      }
      startBlockValue(parent) {
        switch (this.type) {
          case "alias":
          case "scalar":
          case "single-quoted-scalar":
          case "double-quoted-scalar":
            return this.flowScalar(this.type);
          case "block-scalar-header":
            return {
              type: "block-scalar",
              offset: this.offset,
              indent: this.indent,
              props: [this.sourceToken],
              source: ""
            };
          case "flow-map-start":
          case "flow-seq-start":
            return {
              type: "flow-collection",
              offset: this.offset,
              indent: this.indent,
              start: this.sourceToken,
              items: [],
              end: []
            };
          case "seq-item-ind":
            return {
              type: "block-seq",
              offset: this.offset,
              indent: this.indent,
              items: [{ start: [this.sourceToken] }]
            };
          case "explicit-key-ind": {
            this.onKeyLine = true;
            const prev = getPrevProps(parent);
            const start = getFirstKeyStartProps(prev);
            start.push(this.sourceToken);
            return {
              type: "block-map",
              offset: this.offset,
              indent: this.indent,
              items: [{ start, explicitKey: true }]
            };
          }
          case "map-value-ind": {
            this.onKeyLine = true;
            const prev = getPrevProps(parent);
            const start = getFirstKeyStartProps(prev);
            return {
              type: "block-map",
              offset: this.offset,
              indent: this.indent,
              items: [{ start, key: null, sep: [this.sourceToken] }]
            };
          }
        }
        return null;
      }
      atIndentedComment(start, indent) {
        if (this.type !== "comment")
          return false;
        if (this.indent <= indent)
          return false;
        return start.every((st) => st.type === "newline" || st.type === "space");
      }
      *documentEnd(docEnd) {
        if (this.type !== "doc-mode") {
          if (docEnd.end)
            docEnd.end.push(this.sourceToken);
          else
            docEnd.end = [this.sourceToken];
          if (this.type === "newline")
            yield* this.pop();
        }
      }
      *lineEnd(token) {
        switch (this.type) {
          case "comma":
          case "doc-start":
          case "doc-end":
          case "flow-seq-end":
          case "flow-map-end":
          case "map-value-ind":
            yield* this.pop();
            yield* this.step();
            break;
          case "newline":
            this.onKeyLine = false;
          // fallthrough
          case "space":
          case "comment":
          default:
            if (token.end)
              token.end.push(this.sourceToken);
            else
              token.end = [this.sourceToken];
            if (this.type === "newline")
              yield* this.pop();
        }
      }
    };
    exports.Parser = Parser2;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/public-api.js
var require_public_api = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/public-api.js"(exports) {
    "use strict";
    var composer = require_composer();
    var Document2 = require_Document();
    var errors = require_errors();
    var log = require_log();
    var identity = require_identity();
    var lineCounter = require_line_counter();
    var parser = require_parser();
    function parseOptions(options) {
      const prettyErrors = options.prettyErrors !== false;
      const lineCounter$1 = options.lineCounter || prettyErrors && new lineCounter.LineCounter() || null;
      return { lineCounter: lineCounter$1, prettyErrors };
    }
    function parseAllDocuments2(source, options = {}) {
      const { lineCounter: lineCounter2, prettyErrors } = parseOptions(options);
      const parser$1 = new parser.Parser(lineCounter2?.addNewLine);
      const composer$1 = new composer.Composer(options);
      const docs = Array.from(composer$1.compose(parser$1.parse(source)));
      if (prettyErrors && lineCounter2)
        for (const doc of docs) {
          doc.errors.forEach(errors.prettifyError(source, lineCounter2));
          doc.warnings.forEach(errors.prettifyError(source, lineCounter2));
        }
      if (docs.length > 0)
        return docs;
      return Object.assign([], { empty: true }, composer$1.streamInfo());
    }
    function parseDocument2(source, options = {}) {
      const { lineCounter: lineCounter2, prettyErrors } = parseOptions(options);
      const parser$1 = new parser.Parser(lineCounter2?.addNewLine);
      const composer$1 = new composer.Composer(options);
      let doc = null;
      for (const _doc of composer$1.compose(parser$1.parse(source), true, source.length)) {
        if (!doc)
          doc = _doc;
        else if (doc.options.logLevel !== "silent") {
          doc.errors.push(new errors.YAMLParseError(_doc.range.slice(0, 2), "MULTIPLE_DOCS", "Source contains multiple documents; please use YAML.parseAllDocuments()"));
          break;
        }
      }
      if (prettyErrors && lineCounter2) {
        doc.errors.forEach(errors.prettifyError(source, lineCounter2));
        doc.warnings.forEach(errors.prettifyError(source, lineCounter2));
      }
      return doc;
    }
    function parse3(src, reviver, options) {
      let _reviver = void 0;
      if (typeof reviver === "function") {
        _reviver = reviver;
      } else if (options === void 0 && reviver && typeof reviver === "object") {
        options = reviver;
      }
      const doc = parseDocument2(src, options);
      if (!doc)
        return null;
      doc.warnings.forEach((warning) => log.warn(doc.options.logLevel, warning));
      if (doc.errors.length > 0) {
        if (doc.options.logLevel !== "silent")
          throw doc.errors[0];
        else
          doc.errors = [];
      }
      return doc.toJS(Object.assign({ reviver: _reviver }, options));
    }
    function stringify2(value, replacer, options) {
      let _replacer = null;
      if (typeof replacer === "function" || Array.isArray(replacer)) {
        _replacer = replacer;
      } else if (options === void 0 && replacer) {
        options = replacer;
      }
      if (typeof options === "string")
        options = options.length;
      if (typeof options === "number") {
        const indent = Math.round(options);
        options = indent < 1 ? void 0 : indent > 8 ? { indent: 8 } : { indent };
      }
      if (value === void 0) {
        const { keepUndefined } = options ?? replacer ?? {};
        if (!keepUndefined)
          return void 0;
      }
      if (identity.isDocument(value) && !_replacer)
        return value.toString(options);
      return new Document2.Document(value, _replacer, options).toString(options);
    }
    exports.parse = parse3;
    exports.parseAllDocuments = parseAllDocuments2;
    exports.parseDocument = parseDocument2;
    exports.stringify = stringify2;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/index.js
var require_dist = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/index.js"(exports) {
    "use strict";
    var composer = require_composer();
    var Document2 = require_Document();
    var Schema = require_Schema();
    var errors = require_errors();
    var Alias = require_Alias();
    var identity = require_identity();
    var Pair = require_Pair();
    var Scalar = require_Scalar();
    var YAMLMap = require_YAMLMap();
    var YAMLSeq = require_YAMLSeq();
    var cst = require_cst();
    var lexer = require_lexer();
    var lineCounter = require_line_counter();
    var parser = require_parser();
    var publicApi = require_public_api();
    var visit = require_visit();
    exports.Composer = composer.Composer;
    exports.Document = Document2.Document;
    exports.Schema = Schema.Schema;
    exports.YAMLError = errors.YAMLError;
    exports.YAMLParseError = errors.YAMLParseError;
    exports.YAMLWarning = errors.YAMLWarning;
    exports.Alias = Alias.Alias;
    exports.isAlias = identity.isAlias;
    exports.isCollection = identity.isCollection;
    exports.isDocument = identity.isDocument;
    exports.isMap = identity.isMap;
    exports.isNode = identity.isNode;
    exports.isPair = identity.isPair;
    exports.isScalar = identity.isScalar;
    exports.isSeq = identity.isSeq;
    exports.Pair = Pair.Pair;
    exports.Scalar = Scalar.Scalar;
    exports.YAMLMap = YAMLMap.YAMLMap;
    exports.YAMLSeq = YAMLSeq.YAMLSeq;
    exports.CST = cst;
    exports.Lexer = lexer.Lexer;
    exports.LineCounter = lineCounter.LineCounter;
    exports.Parser = parser.Parser;
    exports.parse = publicApi.parse;
    exports.parseAllDocuments = publicApi.parseAllDocuments;
    exports.parseDocument = publicApi.parseDocument;
    exports.stringify = publicApi.stringify;
    exports.visit = visit.visit;
    exports.visitAsync = visit.visitAsync;
  }
});

// src/repo/skillCli.ts
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { basename, join, resolve } from "node:path";

// src/repo/rules.ts
var import_yaml = __toESM(require_dist(), 1);
var RULES_FILE = ".mavisdraw/topology.yml";
var RULES_FILES = [RULES_FILE, ".mavisdraw/topology.yaml"];
var isRulesFile = (path) => RULES_FILES.includes(path);
function matchWildcard(pattern, value) {
  const p = pattern.toLowerCase();
  const v = value.toLowerCase();
  if (!p.includes("*")) return p === v;
  const parts = p.split("*");
  const first = parts[0];
  const last = parts[parts.length - 1];
  if (!v.startsWith(first)) return false;
  if (v.length < first.length + last.length || !v.endsWith(last)) return false;
  let at2 = first.length;
  const end = v.length - last.length;
  for (let i = 1; i < parts.length - 1; i++) {
    const part = parts[i];
    if (!part) continue;
    const found = v.indexOf(part, at2);
    if (found < 0 || found + part.length > end) return false;
    at2 = found + part.length;
  }
  return true;
}
var matchesAny = (patterns, value) => !!patterns && patterns.some((p) => matchWildcard(p, value));
var POSTGRES = {
  id: "postgres",
  name: "PostgreSQL",
  kind: "datastore",
  packages: [
    "pg",
    "postgres",
    "pg-promise",
    "@neondatabase/serverless",
    "@vercel/postgres",
    "psycopg",
    "psycopg2",
    "psycopg2-binary",
    "asyncpg",
    "github.com/lib/pq",
    "github.com/jackc/pgx*",
    "org.postgresql:postgresql",
    "tokio-postgres",
    "npgsql*",
    "aspire.npgsql*",
    "postgrex",
    "psycopg-binary"
  ],
  images: [
    "postgres*",
    "postgis/postgis*",
    "pgvector/*",
    "ankane/pgvector*",
    "timescale/*",
    "bitnami/postgresql*"
  ],
  env: ["DATABASE_URL", "POSTGRES_URL", "PG_URL", "*_DATABASE_URL", "*_DB_URL", "PGHOST"],
  schemes: ["postgres", "postgresql", "jdbc:postgresql"]
};
var BUILTIN_RULES = {
  technologies: [
    POSTGRES,
    {
      id: "mysql",
      name: "MySQL",
      kind: "datastore",
      packages: [
        "mysql",
        "mysql2",
        "@planetscale/database",
        "pymysql",
        "mysqlclient",
        "mysql-connector-python",
        "github.com/go-sql-driver/mysql",
        "mysql:mysql-connector-java",
        "com.mysql:mysql-connector-j",
        "mysql_async",
        "mysqlconnector",
        "pomelo.entityframeworkcore.mysql",
        "myxql"
      ],
      images: ["mysql*", "mariadb*", "bitnami/mysql*"],
      env: ["MYSQL_URL", "MYSQL_HOST"],
      schemes: ["mysql", "mariadb", "jdbc:mysql", "jdbc:mariadb"]
    },
    {
      id: "mongodb",
      name: "MongoDB",
      kind: "datastore",
      packages: [
        "mongodb",
        "mongoose",
        "pymongo",
        "motor",
        "go.mongodb.org/mongo-driver*",
        "org.mongodb:*",
        "org.springframework.boot:spring-boot-starter-data-mongodb*",
        "mongodb.driver",
        "mongoid"
      ],
      images: ["mongo*", "bitnami/mongodb*"],
      env: ["MONGO_URL", "MONGODB_URI", "MONGO_URI", "*_MONGO_URL", "*_MONGODB_URI"],
      schemes: ["mongodb", "mongodb+srv"]
    },
    {
      id: "redis",
      name: "Redis",
      kind: "cache",
      packages: [
        "redis",
        "ioredis",
        "@upstash/redis",
        "aioredis",
        "github.com/redis/go-redis*",
        "github.com/go-redis/redis*",
        "github.com/gomodule/redigo",
        "redis.clients:jedis",
        "io.lettuce:lettuce-core",
        "org.springframework.boot:spring-boot-starter-data-redis",
        "org.redisson:redisson",
        "stackexchange.redis",
        "aspire.stackexchange.redis*",
        "microsoft.extensions.caching.stackexchangeredis",
        "django-redis",
        "predis/predis",
        "redix",
        "sidekiq",
        "resque"
      ],
      images: ["redis*", "valkey*", "bitnami/redis*", "bitnami/valkey*", "eqalpha/keydb*"],
      env: ["REDIS_URL", "REDIS_HOST", "*_REDIS_URL", "*_REDIS_HOST", "CACHE_URL"],
      schemes: ["redis", "rediss"]
    },
    {
      id: "memcached",
      name: "Memcached",
      kind: "cache",
      packages: ["memcached", "memjs", "pymemcache", "dalli", "github.com/bradfitz/gomemcache*"],
      images: ["memcached*"],
      env: ["MEMCACHED_URL", "MEMCACHED_HOST", "MEMCACHE_SERVERS"],
      schemes: ["memcached"]
    },
    {
      id: "kafka",
      name: "Kafka",
      kind: "queue",
      packages: [
        "kafkajs",
        "node-rdkafka",
        "@confluentinc/kafka-javascript",
        "kafka-python",
        "confluent-kafka",
        "aiokafka",
        "github.com/segmentio/kafka-go",
        "github.com/confluentinc/confluent-kafka-go*",
        "github.com/ibm/sarama",
        "github.com/shopify/sarama",
        "github.com/twmb/franz-go*",
        "org.apache.kafka:kafka-clients",
        "org.springframework.kafka:spring-kafka",
        "rdkafka",
        "confluent.kafka",
        "aspire.confluent.kafka",
        "ruby-kafka",
        "karafka"
      ],
      images: ["*kafka*", "redpandadata/redpanda*", "vectorized/redpanda*"],
      env: [
        "KAFKA_BROKERS",
        "KAFKA_BROKER",
        "KAFKA_URL",
        "KAFKA_BOOTSTRAP_SERVERS",
        "*KAFKA_BOOTSTRAP_SERVERS",
        "*_KAFKA_BROKERS",
        "*_KAFKA_URL"
      ],
      schemes: ["kafka"],
      topicEnv: ["*_TOPIC", "TOPIC_*", "*_TOPIC_NAME", "KAFKA_TOPIC*", "*_TOPICS_*"]
    },
    {
      id: "rabbitmq",
      name: "RabbitMQ",
      kind: "queue",
      packages: [
        "amqplib",
        "amqp-connection-manager",
        "pika",
        "aio-pika",
        "kombu",
        "github.com/rabbitmq/amqp091-go",
        "github.com/streadway/amqp",
        "com.rabbitmq:amqp-client",
        "org.springframework.boot:spring-boot-starter-amqp",
        "lapin",
        "rabbitmq.client",
        "aspire.rabbitmq.client*",
        "masstransit.rabbitmq",
        "bunny",
        "php-amqplib/php-amqplib"
      ],
      images: ["rabbitmq*", "bitnami/rabbitmq*"],
      env: [
        "AMQP_URL",
        "RABBITMQ_URL",
        "RABBIT_URL",
        "CLOUDAMQP_URL",
        "*_AMQP_URL",
        "*_RABBITMQ_URL"
      ],
      schemes: ["amqp", "amqps"],
      topicEnv: ["*_QUEUE", "QUEUE_*", "*_QUEUE_NAME", "*_EXCHANGE", "RABBITMQ_QUEUE*"]
    },
    {
      id: "sqs",
      name: "Amazon SQS",
      kind: "queue",
      packages: [
        "@aws-sdk/client-sqs",
        "sqs-consumer",
        "software.amazon.awssdk:sqs",
        "awssdk.sqs",
        "aws-sdk-sqs"
      ],
      env: ["SQS_QUEUE_URL", "*_SQS_QUEUE_URL", "*_SQS_URL"],
      topicEnv: ["*_SQS_QUEUE", "*_SQS_QUEUE_NAME"]
    },
    {
      id: "sns",
      name: "Amazon SNS",
      kind: "queue",
      packages: ["@aws-sdk/client-sns", "software.amazon.awssdk:sns", "aws-sdk-sns"],
      env: ["SNS_TOPIC_ARN", "*_SNS_TOPIC_ARN"]
    },
    {
      id: "nats",
      name: "NATS",
      kind: "queue",
      packages: ["nats", "nats-py", "github.com/nats-io/nats.go", "io.nats:jnats", "async-nats"],
      images: ["nats*"],
      env: ["NATS_URL", "*_NATS_URL"],
      schemes: ["nats"],
      topicEnv: ["*_SUBJECT"]
    },
    {
      id: "pulsar",
      name: "Pulsar",
      kind: "queue",
      packages: ["pulsar-client", "github.com/apache/pulsar-client-go*", "org.apache.pulsar:*"],
      images: ["apachepulsar/*"],
      env: ["PULSAR_URL", "PULSAR_SERVICE_URL"],
      schemes: ["pulsar", "pulsar+ssl"]
    },
    {
      id: "kinesis",
      name: "Amazon Kinesis",
      kind: "queue",
      packages: ["@aws-sdk/client-kinesis", "software.amazon.awssdk:kinesis", "aws-kinesis-agg"],
      topicEnv: ["KINESIS_STREAM*", "*_KINESIS_STREAM", "*_KINESIS_STREAM_NAME"]
    },
    {
      id: "pubsub",
      name: "Google Pub/Sub",
      kind: "queue",
      packages: [
        "@google-cloud/pubsub",
        "google-cloud-pubsub",
        "cloud.google.com/go/pubsub*",
        "com.google.cloud:google-cloud-pubsub",
        "google.cloud.pubsub.v1"
      ],
      env: ["PUBSUB_EMULATOR_HOST"],
      topicEnv: ["*_PUBSUB_TOPIC", "PUBSUB_TOPIC*"]
    },
    {
      id: "servicebus",
      name: "Azure Service Bus",
      kind: "queue",
      packages: [
        "@azure/service-bus",
        "azure-servicebus",
        "com.azure:azure-messaging-servicebus",
        "azure.messaging.servicebus",
        "aspire.azure.messaging.servicebus"
      ],
      env: ["SERVICEBUS_*", "*_SERVICEBUS_CONNECTION*", "AZURE_SERVICE_BUS_*"],
      topicEnv: ["*_SERVICEBUS_QUEUE*", "*_SERVICEBUS_TOPIC*"]
    },
    {
      id: "bullmq",
      name: "BullMQ (Redis)",
      kind: "queue",
      packages: ["bullmq", "bull", "bee-queue"],
      topicEnv: ["*_QUEUE", "*_QUEUE_NAME"]
    },
    {
      id: "sqlite",
      name: "SQLite",
      kind: "datastore",
      packages: [
        "sqlite3",
        "better-sqlite3",
        "github.com/mattn/go-sqlite3",
        "rusqlite",
        "microsoft.entityframeworkcore.sqlite",
        "microsoft.data.sqlite*"
      ],
      schemes: ["sqlite"]
    },
    {
      id: "elasticsearch",
      name: "Elasticsearch",
      kind: "datastore",
      packages: [
        "@elastic/elasticsearch",
        "@opensearch-project/opensearch",
        "elasticsearch",
        "opensearch-py",
        "github.com/elastic/go-elasticsearch*",
        "co.elastic.clients:*",
        "elastic.clients.elasticsearch",
        "org.springframework.boot:spring-boot-starter-data-elasticsearch",
        "chewy"
      ],
      images: ["elasticsearch*", "docker.elastic.co/elasticsearch/*", "opensearchproject/*"],
      env: ["ELASTICSEARCH_URL", "OPENSEARCH_URL", "*_ELASTICSEARCH_URL"]
    },
    {
      id: "cassandra",
      name: "Cassandra",
      kind: "datastore",
      packages: ["cassandra-driver", "github.com/gocql/gocql", "com.datastax.oss:*"],
      images: ["cassandra*", "scylladb/*"],
      env: ["CASSANDRA_HOSTS", "CASSANDRA_CONTACT_POINTS"]
    },
    {
      id: "dynamodb",
      name: "DynamoDB",
      kind: "datastore",
      packages: [
        "@aws-sdk/client-dynamodb",
        "@aws-sdk/lib-dynamodb",
        "software.amazon.awssdk:dynamodb",
        "awssdk.dynamodbv2",
        "aws-sdk-dynamodb"
      ],
      env: ["DYNAMODB_*", "*_DYNAMODB_*", "DYNAMO_TABLE*"]
    },
    {
      id: "gcs",
      name: "Google Cloud Storage",
      kind: "datastore",
      packages: [
        "@google-cloud/storage",
        "google-cloud-storage",
        "cloud.google.com/go/storage",
        "com.google.cloud:google-cloud-storage"
      ],
      env: ["GCS_BUCKET*", "*_GCS_BUCKET*"]
    },
    {
      id: "s3",
      name: "Amazon S3",
      kind: "datastore",
      packages: [
        "@aws-sdk/client-s3",
        "software.amazon.awssdk:s3",
        "awssdk.s3",
        "aws-sdk-s3",
        "github.com/aws/aws-sdk-go-v2/service/s3",
        "minio"
      ],
      images: ["minio/*", "bitnami/minio*"],
      env: ["S3_BUCKET*", "*_S3_BUCKET*"]
    },
    {
      id: "sqlserver",
      name: "SQL Server",
      kind: "datastore",
      packages: [
        "mssql",
        "tedious",
        "pymssql",
        "github.com/microsoft/go-mssqldb",
        "github.com/denisenkom/go-mssqldb",
        "com.microsoft.sqlserver:mssql-jdbc",
        "microsoft.data.sqlclient",
        "microsoft.entityframeworkcore.sqlserver",
        "aspire.microsoft.data.sqlclient",
        "aspire.microsoft.entityframeworkcore.sqlserver"
      ],
      images: ["mcr.microsoft.com/mssql/*", "mcr.microsoft.com/azure-sql-edge*"],
      schemes: ["sqlserver", "mssql", "jdbc:sqlserver"]
    },
    {
      id: "clickhouse",
      name: "ClickHouse",
      kind: "datastore",
      packages: [
        "@clickhouse/client",
        "clickhouse-driver",
        "clickhouse-connect",
        "clickhouse-client",
        "github.com/clickhouse/clickhouse-go*",
        "com.clickhouse:*"
      ],
      images: [
        "clickhouse/clickhouse-server*",
        "yandex/clickhouse-server*",
        "altinity/clickhouse*"
      ],
      env: ["CLICKHOUSE_URL", "CLICKHOUSE_HOST", "*_CLICKHOUSE_URL", "*_CLICKHOUSE_HOST"],
      schemes: ["clickhouse", "jdbc:clickhouse"]
    },
    {
      id: "neo4j",
      name: "Neo4j",
      kind: "datastore",
      packages: ["neo4j-driver", "neo4j", "github.com/neo4j/neo4j-go-driver*", "org.neo4j*"],
      images: ["neo4j*"],
      env: ["NEO4J_URI", "NEO4J_URL"],
      schemes: ["neo4j", "bolt"]
    },
    {
      id: "influxdb",
      name: "InfluxDB",
      kind: "datastore",
      packages: [
        "@influxdata/influxdb-client",
        "influxdb-client",
        "influxdb",
        "github.com/influxdata/influxdb-client-go*"
      ],
      images: ["influxdb*"],
      env: ["INFLUXDB_URL", "INFLUX_URL"]
    },
    {
      id: "etcd",
      name: "etcd",
      kind: "datastore",
      packages: ["etcd3", "go.etcd.io/etcd/client*", "io.etcd:jetcd-core"],
      images: ["quay.io/coreos/etcd*", "gcr.io/etcd-development/etcd*", "bitnami/etcd*"],
      env: ["ETCD_ENDPOINTS", "ETCD_URL"]
    },
    {
      id: "qdrant",
      name: "Qdrant",
      kind: "datastore",
      packages: ["@qdrant/js-client-rest", "qdrant-client", "github.com/qdrant/go-client"],
      images: ["qdrant/qdrant*"],
      env: ["QDRANT_URL", "QDRANT_HOST"]
    },
    {
      id: "bigquery",
      name: "BigQuery",
      kind: "datastore",
      packages: [
        "@google-cloud/bigquery",
        "google-cloud-bigquery",
        "cloud.google.com/go/bigquery",
        "com.google.cloud:google-cloud-bigquery"
      ]
    },
    {
      id: "snowflake",
      name: "Snowflake",
      kind: "datastore",
      packages: [
        "snowflake-sdk",
        "snowflake-connector-python",
        "github.com/snowflakedb/gosnowflake",
        "net.snowflake:snowflake-jdbc"
      ]
    },
    {
      id: "temporal",
      name: "Temporal",
      kind: "external",
      packages: ["@temporalio/client", "@temporalio/worker", "temporalio", "go.temporal.io/sdk"],
      images: ["temporalio/auto-setup*", "temporalio/server*"],
      env: ["TEMPORAL_ADDRESS", "TEMPORAL_HOST"]
    },
    {
      id: "stripe",
      name: "Stripe",
      kind: "external",
      packages: [
        "stripe",
        "github.com/stripe/stripe-go*",
        "com.stripe:stripe-java",
        "stripe.net",
        "stripe/stripe-php"
      ]
    },
    {
      id: "anthropic",
      name: "Anthropic API",
      kind: "external",
      packages: [
        "@anthropic-ai/sdk",
        "@ai-sdk/anthropic",
        "anthropic",
        "langchain-anthropic",
        "@langchain/anthropic",
        "github.com/anthropics/anthropic-sdk-go"
      ]
    },
    {
      id: "openai",
      name: "OpenAI API",
      kind: "external",
      packages: [
        "openai",
        "@ai-sdk/openai",
        "langchain-openai",
        "@langchain/openai",
        "azure.ai.openai*",
        "aspire.azure.ai.openai*",
        "github.com/openai/openai-go*",
        "github.com/sashabaranov/go-openai",
        "ruby-openai"
      ]
    },
    {
      id: "gemini",
      name: "Google Gemini",
      kind: "external",
      packages: [
        "@google/genai",
        "@google/generative-ai",
        "@ai-sdk/google",
        "google-genai",
        "google-generativeai",
        "langchain-google-genai",
        "google.golang.org/genai"
      ]
    },
    {
      id: "slack",
      name: "Slack",
      kind: "external",
      packages: [
        "@slack/web-api",
        "@slack/bolt",
        "slack-sdk",
        "slack-bolt",
        "github.com/slack-go/slack"
      ]
    },
    {
      id: "github",
      name: "GitHub API",
      kind: "external",
      packages: ["@octokit/*", "octokit", "pygithub"]
    },
    {
      id: "sendgrid",
      name: "SendGrid",
      kind: "external",
      packages: ["@sendgrid/mail", "sendgrid", "sendgrid-ruby"]
    },
    { id: "twilio", name: "Twilio", kind: "external", packages: ["twilio"] },
    {
      id: "sentry",
      name: "Sentry",
      kind: "external",
      packages: ["@sentry/*", "sentry-sdk", "sentry-ruby"]
    },
    { id: "supabase", name: "Supabase", kind: "external", packages: ["@supabase/supabase-js"] },
    {
      id: "firebase",
      name: "Firebase",
      kind: "external",
      packages: ["firebase", "firebase-admin"]
    }
  ],
  components: [],
  ignore: []
};
var KINDS = /* @__PURE__ */ new Set(["datastore", "cache", "queue", "external"]);
var MAX_RULES = 200;
var MAX_PATTERNS = 50;
var MAX_STRING = 200;
var str = (v) => typeof v === "string" && v.trim() && v.length <= MAX_STRING ? v.trim() : null;
var strings = (v) => {
  if (!Array.isArray(v)) return void 0;
  const out = v.map(str).filter((s) => !!s);
  return out.length ? out.slice(0, MAX_PATTERNS) : void 0;
};
function parseRules(text2) {
  const problems = [];
  const rules = { technologies: [], components: [], ignore: [] };
  let doc;
  try {
    doc = (0, import_yaml.parse)(text2, {
      maxAliasCount: 20,
      prettyErrors: false,
      logLevel: "error"
    });
  } catch (err) {
    return { rules, problems: [`${RULES_FILE} isn't valid YAML: ${err.message}`] };
  }
  if (!doc || typeof doc !== "object") return { rules, problems };
  const root = doc;
  const techs = Array.isArray(root.technologies) ? root.technologies.slice(0, MAX_RULES) : [];
  for (const [i, raw] of techs.entries()) {
    const t = raw ?? {};
    const id = str(t.id);
    const name = str(t.name) ?? id;
    const kind = str(t.kind);
    if (!id || !name || !kind || !KINDS.has(kind)) {
      problems.push(
        `technologies[${i}] needs an id, a name and a kind (datastore, cache, queue or external)`
      );
      continue;
    }
    rules.technologies.push({
      id: id.toLowerCase().replace(/[^a-z0-9_-]/g, "-"),
      name,
      kind,
      packages: strings(t.packages),
      images: strings(t.images),
      env: strings(t.env),
      schemes: strings(t.schemes),
      topicEnv: strings(t.topicEnv)
    });
  }
  const comps = Array.isArray(root.components) ? root.components.slice(0, MAX_RULES) : [];
  for (const [i, raw] of comps.entries()) {
    const c = raw ?? {};
    const path = str(c.path)?.replace(/^\.\//, "").replace(/\/+$/, "");
    if (!path || path.split("/").some((p) => p === "..")) {
      problems.push(`components[${i}] needs a path inside the repository`);
      continue;
    }
    const kind = c.kind === "app" || c.kind === "library" ? c.kind : void 0;
    rules.components.push({ path, name: str(c.name) ?? void 0, kind });
  }
  rules.ignore = strings(root.ignore) ?? [];
  rules.internal = strings(root.internal) ?? [];
  if (typeof root.source === "boolean") rules.source = root.source;
  else if (root.source !== void 0) problems.push("source is either true or false");
  return { rules, problems };
}
function mergeRules(base, extra) {
  const byId = new Map(base.technologies.map((t) => [t.id, t]));
  for (const t of extra.technologies) byId.set(t.id, t);
  return {
    technologies: Array.from(byId.values()),
    components: [...base.components, ...extra.components],
    ignore: [...base.ignore, ...extra.ignore],
    internal: [...base.internal ?? [], ...extra.internal ?? []],
    ...base.source === false || extra.source === false ? { source: false } : {}
  };
}
var isInternalPackage = (rules, name) => matchesAny(rules.internal, name);
var technologyForPackage = (rules, name) => rules.technologies.find((t) => matchesAny(t.packages, name)) ?? null;
function technologyForImage(rules, image) {
  const bare = image.replace(/[:@].*$/, "").replace(/^(docker\.io\/)?(library\/)?/, "");
  return rules.technologies.find((t) => matchesAny(t.images, bare) || matchesAny(t.images, image)) ?? null;
}
var technologyForEnv = (rules, name) => rules.technologies.find((t) => matchesAny(t.env, name)) ?? null;
function technologyForScheme(rules, url) {
  const m = /^([a-z][a-z0-9+.:-]{1,30}):\/\//i.exec(url);
  if (!m) return null;
  const scheme = m[1].toLowerCase();
  return rules.technologies.find((t) => t.schemes?.some((s) => s.toLowerCase() === scheme)) ?? null;
}
var isIgnored = (rules, path) => matchesAny(rules.ignore, path);

// src/repo/ecosystems.ts
var MAX_LINE = 4e3;
var linesOf = (text2) => text2.split("\n").filter((l) => l.length <= MAX_LINE);
function isDependencyFile(base) {
  return /^requirements([-_.][\w.-]+)?\.txt$/.test(base) || base === "pyproject.toml" || base === "setup.py" || base === "Pipfile" || base === "go.mod" || base === "pom.xml" || base === "build.gradle" || base === "build.gradle.kts" || base === "Cargo.toml" || base === "Gemfile" || base === "composer.json" || base === "mix.exs" || base.endsWith(".csproj");
}
function dependenciesIn(base, text2) {
  if (base === "package.json") return packageJsonDeps(text2);
  if (/^requirements/.test(base)) return requirementsDeps(text2);
  if (base === "pyproject.toml") return pyprojectDeps(text2);
  if (base === "go.mod") return goModDeps(text2);
  if (base === "pom.xml") return pomDeps(text2);
  if (base.startsWith("build.gradle")) return gradleDeps(text2);
  if (base === "Cargo.toml") return cargoDeps(text2);
  if (base.endsWith(".csproj")) return csprojDeps(text2);
  if (base === "Gemfile") return named(text2, /^\s*gem\s*\(?\s*["']([\w.-]+)["']/);
  if (base === "mix.exs") return named(text2, /^\s*\{:(\w+),/);
  if (base === "setup.py") return setupPyDeps(text2);
  if (base === "Pipfile") return pipfileDeps(text2);
  if (base === "composer.json") return composerDeps(text2);
  return [];
}
function named(text2, line) {
  return linesOf(text2).flatMap((l) => line.exec(l)?.[1].toLowerCase() ?? []);
}
function setupPyDeps(text2) {
  const at2 = text2.indexOf("install_requires");
  if (at2 < 0) return [];
  const open = text2.indexOf("[", at2);
  const close = open < 0 ? -1 : text2.indexOf("]", open);
  if (close < 0) return [];
  const list2 = text2.slice(open, Math.min(close, open + 2e4));
  return Array.from(list2.matchAll(/["']([A-Za-z0-9][\w.-]*)/g), (m) => m[1].toLowerCase());
}
function pipfileDeps(text2) {
  const out = [];
  let inPackages = false;
  for (const raw of linesOf(text2)) {
    const line = raw.trim();
    if (line.startsWith("[")) {
      inPackages = line === "[packages]";
      continue;
    }
    const m = inPackages && /^"?([A-Za-z0-9][\w.-]*)"?\s*=/.exec(line);
    if (m) out.push(m[1].toLowerCase());
  }
  return out;
}
function composerDeps(text2) {
  try {
    const { require: require2 } = JSON.parse(text2);
    return Object.keys(require2 ?? {}).filter((name) => name.includes("/")).map((name) => name.toLowerCase());
  } catch {
    return [];
  }
}
function packageJsonDeps(text2) {
  try {
    const pkg = JSON.parse(text2);
    return [
      ...Object.keys(pkg.dependencies ?? {}),
      ...Object.keys(pkg.peerDependencies ?? {}),
      ...Object.keys(pkg.optionalDependencies ?? {})
    ];
  } catch {
    return [];
  }
}
function requirementsDeps(text2) {
  const out = [];
  for (const raw of linesOf(text2)) {
    const line = raw.trim();
    if (!line || line.startsWith("#") || line.startsWith("-")) continue;
    const m = /^([A-Za-z0-9][A-Za-z0-9._-]*)/.exec(line);
    if (m) out.push(m[1].toLowerCase());
  }
  return out;
}
function pyprojectDeps(text2) {
  const out = [];
  let section = "";
  let inList = false;
  for (const raw of linesOf(text2)) {
    const line = raw.trim();
    if (line.startsWith("[")) {
      section = line;
      inList = false;
      continue;
    }
    if (section === "[project]") {
      if (/^dependencies\s*=\s*\[/.test(line)) inList = true;
      if (inList) {
        for (const q of line.matchAll(/["']([A-Za-z0-9][A-Za-z0-9._-]*)/g))
          out.push(q[1].toLowerCase());
        if (line.includes("]")) inList = false;
      }
    } else if (/^\[tool\.poetry(\.group\.[\w-]+)?\.dependencies\]$/.test(section)) {
      const m = /^([A-Za-z0-9][A-Za-z0-9._-]*)\s*=/.exec(line);
      if (m && m[1] !== "python") out.push(m[1].toLowerCase());
    }
  }
  return out;
}
function goModDeps(text2) {
  const out = [];
  let inBlock = false;
  for (const raw of linesOf(text2)) {
    const line = raw.trim();
    if (line.endsWith("// indirect")) continue;
    if (/^require\s*\($/.test(line)) {
      inBlock = true;
      continue;
    }
    if (inBlock && line === ")") {
      inBlock = false;
      continue;
    }
    const m = inBlock ? /^([^\s/]+\/\S+)\s/.exec(line) : /^require\s+(\S+)\s/.exec(line);
    if (m) out.push(m[1].toLowerCase());
  }
  return out;
}
function pomDeps(text2) {
  const out = [];
  const blocks2 = text2.split("<dependency>").slice(1, 500);
  for (const block of blocks2) {
    const end = block.indexOf("</dependency>");
    const body = end >= 0 ? block.slice(0, end) : block.slice(0, 2e3);
    const g = /<groupId>\s*([\w.-]+)\s*<\/groupId>/.exec(body)?.[1];
    const a = /<artifactId>\s*([\w.-]+)\s*<\/artifactId>/.exec(body)?.[1];
    if (g && a) out.push(`${g}:${a}`.toLowerCase());
  }
  return out;
}
function gradleDeps(text2) {
  const out = [];
  for (const line of linesOf(text2)) {
    for (const m of line.matchAll(/["']([\w.-]+):([\w.-]+)(:[^"']*)?["']/g)) {
      out.push(`${m[1]}:${m[2]}`.toLowerCase());
    }
    const g = /group\s*[:=]\s*["']([\w.-]+)["']/.exec(line)?.[1];
    const n = /name\s*[:=]\s*["']([\w.-]+)["']/.exec(line)?.[1];
    if (g && n) out.push(`${g}:${n}`.toLowerCase());
  }
  return out;
}
function cargoDeps(text2) {
  const out = [];
  let inDeps = false;
  for (const raw of linesOf(text2)) {
    const line = raw.trim();
    if (line.startsWith("[")) {
      const table = /^\[(?:target\.[^\]]+\.)?dependencies(?:\.([\w-]+))?\]$/.exec(line);
      inDeps = !!table && !table[1];
      if (table?.[1]) out.push(table[1].toLowerCase());
      continue;
    }
    if (!inDeps) continue;
    const m = /^([A-Za-z0-9_-]+)\s*=/.exec(line);
    if (m) out.push(m[1].toLowerCase());
  }
  return out;
}
function csprojDeps(text2) {
  const out = [];
  for (const line of linesOf(text2)) {
    for (const m of line.matchAll(/<PackageReference\s+Include="([\w.-]+)"/g)) {
      out.push(m[1].toLowerCase());
    }
  }
  return out;
}
function groupIn(text2) {
  const parent = /<parent>([\s\S]{0,4000}?)<\/parent>/.exec(text2);
  const own = text2.replace(/<parent>[\s\S]{0,4000}?<\/parent>/, "").split(/<(?:dependencies|dependencyManagement|build|profiles)>/)[0];
  const group = /<groupId>\s*([\w.-]+)\s*<\/groupId>/;
  return group.exec(own)?.[1] ?? (parent ? group.exec(parent[1])?.[1] : void 0);
}
function nameIn(base, text2) {
  if (base === "pom.xml") {
    const withoutParent = text2.replace(/<parent>[\s\S]{0,4000}?<\/parent>/, "");
    return /<artifactId>\s*([\w.-]+)\s*<\/artifactId>/.exec(withoutParent)?.[1];
  }
  if (base.endsWith(".csproj")) return base.replace(/\.csproj$/, "");
  if (base === "mix.exs") return /\bapp:\s*:(\w+)/.exec(text2)?.[1];
  if (base === "composer.json") {
    try {
      const { name } = JSON.parse(text2);
      return typeof name === "string" ? name.split("/").pop() : void 0;
    } catch {
      return void 0;
    }
  }
  return void 0;
}

// src/repo/sources.ts
var LANGUAGES = {
  js: "js",
  jsx: "js",
  mjs: "js",
  cjs: "js",
  ts: "js",
  tsx: "js",
  mts: "js",
  cts: "js",
  py: "python",
  java: "jvm",
  kt: "jvm",
  go: "go",
  cs: "csharp",
  rs: "rust"
};
function sourceLanguage(path) {
  const base = path.split("/").pop() ?? "";
  if (/\.(d\.[cm]?ts|min\.js)$/.test(base)) return null;
  return LANGUAGES[base.slice(base.lastIndexOf(".") + 1)] ?? null;
}
var TEST_FILE = /(^|\/)(tests?|__tests__|__mocks__|mocks?|spec|specs|e2e|testdata|testing|androidTest)\/|(^|\/)(test_[^/]*|conftest)\.py$|[._-](test|spec|mock|stories)\.[a-z]+$|_test\.(go|py)$|(Tests?|IT|Spec)\.(java|kt|cs)$/;
var isServiceSource = (path) => sourceLanguage(path) !== null && !TEST_FILE.test(path);
var MAX_SOURCE_CHARS = 256 * 1024;
var MAX_SOURCE_FILES = 100;
var MESSAGING_PATH = /kafka|queue|topic|event|messag|producer|consumer|publish|subscri|listener|worker|job|broker|amqp|rabbit|nats|pubsub|sqs|sns|stream|processor|channel/i;
var PRODUCER = /produc|kafka|writer|publish/i;
var CONSUMER = /consum|reader|kafka|subscri/i;
var NATS = /^(nc|js|conn|connection)$|nats|jetstream/i;
var CALLS = [
  // Kafka
  {
    on: ["kafka"],
    name: "send",
    langs: ["js"],
    how: "publishes",
    keys: ["topic"],
    not: /messaging|fcm|firebase/i
  },
  { on: ["kafka"], name: "sendBatch", langs: ["js"], how: "publishes", keys: ["topic"] },
  { on: ["kafka"], name: "subscribe", langs: ["js"], how: "consumes", keys: ["topic", "topics"] },
  {
    on: ["kafka"],
    name: "subscribe",
    langs: ["js", "jvm", "rust"],
    how: "consumes",
    receiver: CONSUMER,
    at: 0
  },
  {
    on: ["kafka"],
    name: "subscribe",
    langs: ["python"],
    how: "consumes",
    receiver: CONSUMER,
    keys: ["topics"],
    at: 0
  },
  {
    on: ["kafka"],
    name: "produce",
    langs: ["js", "python"],
    how: "publishes",
    receiver: PRODUCER,
    keys: ["topic"],
    at: 0
  },
  ...["send", "send_and_wait"].map((name) => ({
    on: ["kafka"],
    name,
    langs: ["python"],
    how: "publishes",
    receiver: PRODUCER,
    keys: ["topic"],
    at: 0
  })),
  ...["KafkaConsumer", "AIOKafkaConsumer"].map((name) => ({
    on: ["kafka"],
    name,
    langs: ["python"],
    how: "consumes",
    at: 0,
    rest: true
  })),
  { on: ["kafka"], name: "KafkaListener", langs: ["jvm"], how: "consumes", keys: ["topics"] },
  {
    on: ["kafka"],
    name: "send",
    langs: ["jvm"],
    how: "publishes",
    receiver: /template|kafka/i,
    at: 0
  },
  { on: ["kafka"], name: "ProducerRecord", langs: ["jvm"], how: "publishes", at: 0 },
  {
    on: ["kafka"],
    name: "stream",
    langs: ["jvm"],
    how: "consumes",
    receiver: /builder/i,
    at: 0
  },
  ...["Message", "Writer", "WriterConfig"].map((name) => ({
    on: ["kafka"],
    name,
    langs: ["go"],
    how: "publishes",
    receiver: /kafka/i,
    keys: ["Topic"]
  })),
  { on: ["kafka"], name: "ProducerMessage", langs: ["go"], how: "publishes", keys: ["Topic"] },
  {
    on: ["kafka"],
    name: "Record",
    langs: ["go"],
    how: "publishes",
    receiver: /kgo/,
    keys: ["Topic"]
  },
  {
    on: ["kafka"],
    name: "ReaderConfig",
    langs: ["go"],
    how: "consumes",
    keys: ["Topic", "GroupTopics"]
  },
  { on: ["kafka"], name: "SubscribeTopics", langs: ["go"], how: "consumes", at: 0 },
  { on: ["kafka"], name: "ConsumePartition", langs: ["go"], how: "consumes", at: 0 },
  { on: ["kafka"], name: "ConsumeTopics", langs: ["go"], how: "consumes", at: 0, rest: true },
  { on: ["kafka"], name: "ProduceAsync", langs: ["csharp"], how: "publishes", at: 0 },
  {
    on: ["kafka"],
    name: "Produce",
    langs: ["csharp"],
    how: "publishes",
    receiver: PRODUCER,
    at: 0
  },
  {
    on: ["kafka"],
    name: "Subscribe",
    langs: ["csharp", "go"],
    how: "consumes",
    receiver: CONSUMER,
    at: 0
  },
  { on: ["kafka"], name: "to", langs: ["rust"], how: "publishes", receiver: /Record$/, at: 0 },
  // NestJS, over whichever broker it uses
  ...["EventPattern", "MessagePattern"].map((name) => ({
    on: ["kafka", "rabbitmq", "nats"],
    name,
    langs: ["js"],
    how: "consumes",
    at: 0
  })),
  // RabbitMQ: an exchange, or the queue when it's published to directly
  { on: ["rabbitmq"], name: "sendToQueue", langs: ["js"], how: "publishes", at: 0 },
  {
    on: ["rabbitmq"],
    name: "publish",
    langs: ["js"],
    how: "publishes",
    receiver: /^ch|channel|rabbit|amqp/i,
    at: 0
  },
  {
    on: ["rabbitmq"],
    name: "consume",
    langs: ["js"],
    how: "consumes",
    receiver: /^ch|channel|rabbit|amqp/i,
    at: 0
  },
  { on: ["rabbitmq"], name: "RabbitSubscribe", langs: ["js"], how: "consumes", keys: ["queue"] },
  {
    on: ["rabbitmq"],
    name: "basic_publish",
    langs: ["python"],
    how: "publishes",
    keys: ["exchange", "routing_key"],
    at: 0
  },
  {
    on: ["rabbitmq"],
    name: "basic_consume",
    langs: ["python"],
    how: "consumes",
    keys: ["queue"],
    at: 0
  },
  {
    on: ["rabbitmq"],
    name: "RabbitListener",
    langs: ["jvm"],
    how: "consumes",
    keys: ["queues"]
  },
  { on: ["rabbitmq"], name: "convertAndSend", langs: ["jvm"], how: "publishes", at: 0 },
  { on: ["rabbitmq"], name: "basicPublish", langs: ["jvm"], how: "publishes", at: 0 },
  { on: ["rabbitmq"], name: "basicConsume", langs: ["jvm"], how: "consumes", at: 0 },
  {
    on: ["rabbitmq"],
    name: "Publish",
    langs: ["go"],
    how: "publishes",
    receiver: /^ch|channel|rabbit|amqp/i,
    at: 0
  },
  { on: ["rabbitmq"], name: "PublishWithContext", langs: ["go"], how: "publishes", at: 1 },
  {
    on: ["rabbitmq"],
    name: "Consume",
    langs: ["go"],
    how: "consumes",
    receiver: /^ch|channel|rabbit|amqp/i,
    at: 0
  },
  { on: ["rabbitmq"], name: "ConsumeWithContext", langs: ["go"], how: "consumes", at: 1 },
  ...["BasicPublish", "BasicPublishAsync"].map((name) => ({
    on: ["rabbitmq"],
    name,
    langs: ["csharp"],
    how: "publishes",
    keys: ["exchange", "routingKey"],
    at: 0
  })),
  ...["BasicConsume", "BasicConsumeAsync"].map((name) => ({
    on: ["rabbitmq"],
    name,
    langs: ["csharp"],
    how: "consumes",
    keys: ["queue"],
    at: 0
  })),
  // BullMQ
  ...["Queue", "Bull"].map((name) => ({
    on: ["bullmq"],
    name,
    langs: ["js"],
    how: "publishes",
    at: 0,
    isNew: true
  })),
  { on: ["bullmq"], name: "Worker", langs: ["js"], how: "consumes", at: 0, isNew: true },
  { on: ["bullmq"], name: "InjectQueue", langs: ["js"], how: "publishes", at: 0 },
  { on: ["bullmq"], name: "Processor", langs: ["js"], how: "consumes", keys: ["name"], at: 0 },
  // NATS
  ...["publish", "Publish", "request", "Request"].map((name) => ({
    on: ["nats"],
    name,
    langs: ["js", "python", "go", "jvm", "rust"],
    how: "publishes",
    receiver: NATS,
    at: 0
  })),
  ...["subscribe", "Subscribe", "QueueSubscribe", "queue_subscribe"].map((name) => ({
    on: ["nats"],
    name,
    langs: ["js", "python", "go", "jvm", "rust"],
    how: "consumes",
    receiver: NATS,
    at: 0
  })),
  // Amazon SQS, SNS and Kinesis
  ...["SendMessageCommand", "SendMessageBatchCommand", "send_message", "send_message_batch"].map(
    (name) => ({
      on: ["sqs"],
      name,
      langs: ["js", "python"],
      how: "publishes",
      keys: ["QueueUrl"]
    })
  ),
  ...["ReceiveMessageCommand", "receive_message"].map((name) => ({
    on: ["sqs"],
    name,
    langs: ["js", "python"],
    how: "consumes",
    keys: ["QueueUrl"]
  })),
  {
    on: ["sqs"],
    name: "create",
    langs: ["js"],
    how: "consumes",
    receiver: /^Consumer$/,
    keys: ["queueUrl"]
  },
  { on: ["sqs"], name: "SqsListener", langs: ["jvm"], how: "consumes", keys: ["value"], at: 0 },
  { on: ["sns"], name: "PublishCommand", langs: ["js"], how: "publishes", keys: ["TopicArn"] },
  {
    on: ["sns"],
    name: "publish",
    langs: ["python"],
    how: "publishes",
    keys: ["TopicArn"]
  },
  ...["PutRecordCommand", "PutRecordsCommand", "put_record", "put_records"].map((name) => ({
    on: ["kinesis"],
    name,
    langs: ["js", "python"],
    how: "publishes",
    keys: ["StreamName"]
  })),
  // Google Pub/Sub and Azure Service Bus
  { on: ["pubsub"], name: "topic", langs: ["js"], how: "publishes", at: 0 },
  { on: ["pubsub"], name: "topic_path", langs: ["python"], how: "publishes", at: 1 },
  { on: ["pubsub"], name: "Topic", langs: ["go"], how: "publishes", at: 0 },
  ...["createSender", "CreateSender"].map((name) => ({
    on: ["servicebus"],
    name,
    langs: ["js", "csharp"],
    how: "publishes",
    at: 0
  })),
  ...["createReceiver", "CreateReceiver", "CreateProcessor"].map((name) => ({
    on: ["servicebus"],
    name,
    langs: ["js", "csharp"],
    how: "consumes",
    at: 0
  })),
  ...["get_queue_sender", "get_topic_sender"].map((name) => ({
    on: ["servicebus"],
    name,
    langs: ["python"],
    how: "publishes",
    keys: ["queue_name", "topic_name"],
    at: 0
  })),
  {
    on: ["servicebus"],
    name: "get_queue_receiver",
    langs: ["python"],
    how: "consumes",
    keys: ["queue_name"],
    at: 0
  },
  // Pulsar
  ...["createProducer", "ProducerOptions", "create_producer"].map((name) => ({
    on: ["pulsar"],
    name,
    langs: ["js", "python", "go"],
    how: "publishes",
    keys: ["topic", "Topic"],
    ...name === "create_producer" ? { at: 0 } : {}
  })),
  { on: ["pulsar"], name: "ConsumerOptions", langs: ["go"], how: "consumes", keys: ["Topic"] },
  { on: ["pulsar"], name: "subscribe", langs: ["js"], how: "consumes", keys: ["topic"] },
  {
    on: ["pulsar"],
    name: "subscribe",
    langs: ["python"],
    how: "consumes",
    receiver: /client|pulsar/i,
    keys: ["topic"],
    at: 0
  }
];
var SOURCE_BROKERS = new Set(CALLS.flatMap((c) => c.on));
var BY_NAME = /* @__PURE__ */ new Map();
for (const c of CALLS) BY_NAME.set(c.name, [...BY_NAME.get(c.name) ?? [], c]);
var MAX_CALLS = 200;
var MAX_CONSTANTS = 500;
var MAX_LOOKED_AT = 2e3;
var MAX_ARGUMENTS = 6e3;
var isWord = (c) => c !== void 0 && /[\w$]/.test(c);
function withoutComments(text2, lang) {
  const out = [];
  const blank = (from, to) => {
    out.push(text2.slice(from, to).replace(/[^\n]/g, " "));
  };
  let i = 0;
  let kept = 0;
  const skipTo = (end) => {
    out.push(text2.slice(kept, i));
    blank(i, end);
    i = kept = end;
  };
  const endOf = (mark, from) => {
    const at2 = text2.indexOf(mark, from);
    return at2 < 0 ? text2.length : at2 + mark.length;
  };
  while (i < text2.length) {
    const c = text2[i];
    const next = text2[i + 1];
    if (lang === "python") {
      if (c === "#") {
        const end = text2.indexOf("\n", i);
        skipTo(end < 0 ? text2.length : end);
        continue;
      }
      if ((c === '"' || c === "'") && next === c && text2[i + 2] === c) {
        skipTo(endOf(c.repeat(3), i + 3));
        continue;
      }
    } else if (c === "/" && next === "/") {
      const end = text2.indexOf("\n", i);
      skipTo(end < 0 ? text2.length : end);
      continue;
    } else if (c === "/" && next === "*") {
      skipTo(endOf("*/", i + 2));
      continue;
    }
    if (c === '"' || c === "'" || c === "`") i = endOfString(text2, i);
    else i++;
  }
  out.push(text2.slice(kept));
  return out.join("");
}
function endOfString(text2, at2) {
  const quote = text2[at2];
  for (let i = at2 + 1; i < text2.length; i++) {
    const c = text2[i];
    if (c === "\\") i++;
    else if (c === quote) return i + 1;
    else if (c === "\n" && quote !== "`") return i;
  }
  return text2.length;
}
var CLOSES = { "(": ")", "[": "]", "{": "}" };
function insideOf(text2, open) {
  const parts = [];
  const stack = [CLOSES[text2[open]]];
  let from = open + 1;
  const limit = Math.min(text2.length, open + MAX_ARGUMENTS);
  for (let i = open + 1; i < limit; ) {
    const c = text2[i];
    if (c === '"' || c === "'" || c === "`") {
      i = endOfString(text2, i);
      continue;
    }
    if (CLOSES[c]) stack.push(CLOSES[c]);
    else if (c === ")" || c === "]" || c === "}") {
      if (stack.pop() !== c) return null;
      if (stack.length === 0) {
        parts.push(text2.slice(from, i));
        return parts.map((p) => p.trim()).filter((p, n) => p || n < parts.length - 1);
      }
    } else if (c === "," && stack.length === 1) {
      parts.push(text2.slice(from, i));
      from = i + 1;
    }
    i++;
  }
  return null;
}
var NAMED = /^(?:['"]?)([A-Za-z_]\w*)(?:['"]?)\s*(?::(?!:)|=(?![=>]))\s*/;
function named2(args, keys, depth = 0) {
  const here = [];
  for (const key of keys) {
    for (const arg of args) {
      const m = NAMED.exec(arg);
      if (m?.[1] === key) here.push(arg.slice(m[0].length));
      else if (arg === key && depth > 0) here.push(arg);
    }
    if (here.length > 0) return here;
  }
  if (depth >= 4) return [];
  const deeper = [];
  for (const arg of args) {
    const m = NAMED.exec(arg);
    if (m && /^(messages|value|data|body|payload|headers|key|Value|Headers|Body)$/.test(m[1])) {
      if (m[1] !== "messages" || !/^\[\s*\{\s*topic\b/.test(arg.slice(m[0].length))) continue;
    }
    const value = m ? arg.slice(m[0].length) : arg;
    const open = /^[&*]?[\w.]*\s*(?=[[{])/.exec(value);
    if (!open) continue;
    const inner = insideOf(value, open[0].length);
    if (inner) deeper.push(...named2(inner, keys, depth + 1));
  }
  return deeper;
}
var ENV_CALL = /^[\w.:]*(?:getenv|Getenv|environ\.get|GetEnvironmentVariable|env::var|LookupEnv)\(\s*["'](\w{1,100})["']\s*(?:,\s*["']([^"'\n]{1,200})["']\s*)?\)/;
var ENV_READ = /^(?:process\.env|Bun\.env|import\.meta\.env|os\.environ)(?:\.(\w{1,100})|\[\s*["'](\w{1,100})["']\s*\])/;
var CONFIG_CALL = /^[\w.]{0,80}(?:config|Config|settings|Settings|env|environment)\w{0,20}\.(?:get|getOrThrow|getString|getProperty|require)(?:<\w+>)?\(\s*["']([\w.-]{1,100})["']/;
var DEFAULT = /^\s*!?\s*(?:\?\?|\|\||\?:|or\b)\s*["'`]([^"'`\n]{1,200})["'`]/;
var LIST = /^(?:(?:List|Set|Arrays|Collections|ImmutableList|ImmutableSet)\.(?:of|asList|singletonList|singleton)|listOf|setOf|arrayOf|mutableListOf)\s*(?=\()|^(?:&|new\s+(?:string\s*)?\[\s*\d*\s*\]\s*|new\s+List<string>\s*(?:\(\s*\))?\s*|\[\]string|vec!)?\s*(?=[[{])/;
function expressions(raw, lang, depth = 0) {
  const text2 = raw.trim().slice(0, MAX_ARGUMENTS);
  const literal2 = /^(?:[bru]|@)?(["'`])/i.exec(text2);
  if (literal2) {
    const start = literal2[0].length - 1;
    const end = endOfString(text2, start);
    const after = text2.slice(end).trim();
    if (after && !/^(\.(to_string|to_owned|into|as_str)\(\)|as const\b|as string\b)/.test(after))
      return [];
    const value = text2.slice(start + 1, end - 1);
    const property = lang === "jvm" ? /^\\?\$\{([\w.-]+)(?::([^}]*))?\}$/.exec(value) : null;
    if (property) {
      return [{ setting: property[1], ...property[2] ? { or: property[2] } : {} }];
    }
    if (literal2[1] === "`" && value.includes("${")) return [];
    return [{ is: value }];
  }
  const list2 = LIST.exec(text2);
  if (list2 && depth < 2) {
    const inner = insideOf(text2, list2[0].length);
    return (inner ?? []).slice(0, 50).flatMap((v) => expressions(v, lang, depth + 1));
  }
  const env = ENV_CALL.exec(text2) ?? ENV_READ.exec(text2) ?? CONFIG_CALL.exec(text2);
  if (env) {
    const name = env[1] ?? env[2];
    const inCall = ENV_CALL.test(text2) ? env[2] : void 0;
    const or = inCall ?? DEFAULT.exec(text2.slice(closeAfter(text2, env[0].length)))?.[1];
    return [{ setting: name, ...or ? { or } : {} }];
  }
  const ref = /^&?((?:[A-Za-z_$][\w$]*)(?:(?:\.|::|\?\.)[A-Za-z_$][\w$]*){0,5})!?$/.exec(text2);
  if (ref) {
    const path = ref[1].replace(/\?\.|::/g, ".").replace(/^(this|self)\./, "").replace(/\.(value|name\(\))$/, "");
    return path ? [{ ref: path }] : [];
  }
  return [];
}
function closeAfter(text2, at2) {
  const m = /^[^()\n]{0,200}\)/.exec(text2.slice(at2));
  return text2[at2 - 1] === ")" || !m ? at2 : at2 + m[0].length;
}
var MODIFIERS = "(?:(?:export|public|private|protected|internal|static|final|const|let|var|val|readonly|override|String|string|pub)[ \\t]+){0,6}";
var ASSIGNED = new RegExp(
  `^[ \\t]*${MODIFIERS}([A-Za-z_$][\\w$]{0,80})(?:[ \\t]+string|[ \\t]*:[ \\t]*[\\w&'. ]{1,40})?[ \\t]*:?=[ \\t]*(\\S.{0,300})$`,
  "gm"
);
var SPRING_VALUE = new RegExp(
  `@Value\\([ \\t]*"([^"\\n]{1,200})"[ \\t]*\\)\\s{0,40}${MODIFIERS}([A-Za-z_]\\w{0,80})`,
  "g"
);
var CONTAINER = /\b(?:(?:enum|class|interface|object|struct|record)[ \t]+([A-Za-z_]\w{0,80})[^{;\n]{0,120}|(?:const|let|var)[ \t]+([A-Za-z_]\w{0,80})[^{;\n=]{0,80}=[ \t]*(?:Object\.freeze\()?)\{/g;
var MAX_CONTAINERS = 200;
var ENTRY = new RegExp(
  `(?:^|[,{;])[ \\t]*${MODIFIERS}['"]?([A-Za-z_]\\w{0,80})['"]?[ \\t]*(?:[:=(])[ \\t]*(["'\`][^"'\`\\n]{1,200}["'\`]|process\\.env\\b[^,;\\n]{1,200})`,
  "gm"
);
function readSource(path, source) {
  const facts = { calls: [], constants: [] };
  const lang = sourceLanguage(path);
  if (!lang || source.length > MAX_SOURCE_CHARS) return facts;
  const text2 = withoutComments(source, lang);
  const constant = (name, value) => {
    if (facts.constants.length >= MAX_CONSTANTS) return;
    const [expr, ...more] = expressions(value.replace(/;\s*$/, ""), lang);
    if (expr && more.length === 0 && !("ref" in expr)) facts.constants.push([name, expr]);
  };
  for (const m of text2.matchAll(ASSIGNED)) constant(m[1], m[2]);
  for (const m of text2.matchAll(SPRING_VALUE)) constant(m[2], `"${m[1]}"`);
  let containers = 0;
  for (const m of text2.matchAll(CONTAINER)) {
    if (facts.constants.length >= MAX_CONSTANTS || ++containers > MAX_CONTAINERS) break;
    const open = m.index + m[0].length - 1;
    for (const e of bodyOf(text2, open).matchAll(ENTRY)) constant(`${m[1] ?? m[2]}.${e[1]}`, e[2]);
  }
  let lookedAt = 0;
  for (let i = 0; i < text2.length && facts.calls.length < MAX_CALLS; i++) {
    const c = text2[i];
    if (c === '"' || c === "'" || c === "`") {
      i = endOfString(text2, i) - 1;
      continue;
    }
    if (c !== "(" && !(c === "{" && lang === "go")) continue;
    const callee = calleeBefore(text2, i);
    const calls = callee && BY_NAME.get(callee.name);
    if (!calls) continue;
    const fits = calls.filter(
      (call) => call.langs.includes(lang) && (!call.receiver || call.receiver.test(callee.receiver)) && !call.not?.test(callee.receiver) && (!call.isNew || callee.isNew)
    );
    if (fits.length === 0) continue;
    if (++lookedAt > MAX_LOOKED_AT) break;
    const args = insideOf(text2, i);
    if (!args) continue;
    for (const call of fits) {
      const names = channelsOf(call, args, lang);
      if (names.length === 0) continue;
      const at2 = callee.receiver ? `${callee.receiver}.${callee.name}` : callee.name;
      facts.calls.push({ on: call.on, how: call.how, names, at: at2 });
    }
  }
  return facts;
}
function bodyOf(text2, open) {
  let depth = 0;
  const limit = Math.min(text2.length, open + 2e4);
  for (let i = open; i < limit; ) {
    const c = text2[i];
    if (c === '"' || c === "'" || c === "`") {
      i = endOfString(text2, i);
      continue;
    }
    if (c === "{") depth++;
    else if (c === "}" && --depth === 0) return text2.slice(open, i);
    i++;
  }
  return "";
}
function channelsOf(call, args, lang) {
  const positional = args.filter((a) => !NAMED.test(a) || /^["'`]/.test(a));
  const empty = (e) => "is" in e && e.is === "";
  if (call.keys) {
    for (const key of call.keys) {
      const found = named2(args, [key]).flatMap((v) => expressions(v, lang));
      const names = found.filter((e) => !empty(e));
      if (names.length > 0) return names;
    }
  }
  if (call.at === void 0) return [];
  if (call.rest) return positional.slice(call.at).flatMap((v) => expressions(v, lang));
  const first = expressions(positional[call.at] ?? "", lang);
  if (first.length === 1 && empty(first[0])) {
    return expressions(positional[call.at + 1] ?? "", lang).filter((e) => !empty(e));
  }
  return first;
}
function calleeBefore(text2, open) {
  let i = open - 1;
  const spaces = () => {
    const from = i;
    while (i >= 0 && from - i < 40 && /\s/.test(text2[i])) i--;
  };
  const word = () => {
    const end = i + 1;
    while (i >= 0 && end - i < 100 && isWord(text2[i])) i--;
    return text2.slice(i + 1, end);
  };
  const over = (close, opener) => {
    if (text2[i] !== close) return true;
    let depth = 0;
    const from = i;
    for (; i >= 0 && from - i < 300; i--) {
      if (text2[i] === close) depth++;
      else if (text2[i] === opener && --depth === 0) {
        i--;
        return true;
      }
    }
    return false;
  };
  spaces();
  if (!over(">", "<")) return null;
  const name = word();
  if (!name || !BY_NAME.has(name)) return null;
  const before = i;
  spaces();
  let receiver = "";
  if (text2[i] === "." || text2[i] === ":" && text2[i - 1] === ":") {
    i -= text2[i] === ":" ? 2 : 1;
    if (text2[i] === "?" || text2[i] === "!") i--;
    spaces();
    if (!over(")", "(") || !over(">", "<")) return { name, receiver, isNew: false };
    receiver = word();
    return { name, receiver, isNew: false };
  }
  const keyword = i < before ? word() : "";
  if (/^(function|def|func|fun|fn|void|async)$/.test(keyword)) return null;
  return { name, receiver, isNew: keyword === "new" };
}
var settingKey = (name) => name.toUpperCase().replace(/[^A-Z0-9]+/g, "_");
var isConstantName = (name) => /^[A-Z][A-Z0-9_]+$/.test(name) || /^[A-Z][a-z0-9]+[A-Z]\w*$/.test(name);
function shortName(value) {
  if (/^https?:\/\/[\w.-]*(sqs|queue)[\w.-]*\//.test(value) || /^(non-)?persistent:\/\//.test(value))
    return value.split("/").pop() ?? "";
  if (/^arn:[\w-]+:(sqs|sns|kinesis):/.test(value)) return value.split(/[:/]/).pop() ?? "";
  const path = /^projects\/[^/]+\/topics\/([^/]+)$/.exec(value);
  return path ? path[1] : value;
}
function channelsIn(files, settings, isOwn = () => true) {
  const put = (map2, name, value) => {
    const known = map2.get(name);
    if (known === void 0) map2.set(name, value);
    else if (JSON.stringify(known) !== JSON.stringify(value)) map2.set(name, null);
  };
  const shared = /* @__PURE__ */ new Map();
  for (const { facts } of files) {
    for (const [name, value] of facts.constants) {
      if (name.includes(".") || isConstantName(name)) put(shared, name, value);
    }
  }
  const bySetting = /* @__PURE__ */ new Map();
  for (const [name, value] of settings) {
    if (!bySetting.has(settingKey(name))) bySetting.set(settingKey(name), value);
  }
  const out = [];
  for (const { path, facts } of files) {
    if (!isOwn(path) || facts.calls.length === 0) continue;
    const local = /* @__PURE__ */ new Map();
    for (const [name, value] of facts.constants) put(local, name, value);
    const resolve2 = (e) => {
      if ("is" in e) return e.is;
      if ("setting" in e) return bySetting.get(settingKey(e.setting)) ?? e.or ?? null;
      const last = e.ref.split(".").pop();
      const pair = e.ref.split(".").slice(-2).join(".");
      const found = local.get(e.ref) ?? shared.get(e.ref) ?? shared.get(pair) ?? (isConstantName(last) || e.ref === last ? local.get(last) : void 0) ?? (isConstantName(last) ? shared.get(last) : void 0);
      if (found) return "ref" in found ? null : resolve2(found);
      return found === void 0 && /^[A-Z][A-Z0-9_]+$/.test(last) ? bySetting.get(settingKey(last)) ?? null : null;
    };
    for (const call of facts.calls) {
      for (const e of call.names) {
        const value = resolve2(e);
        const name = value === null ? "" : shortName(value.trim());
        if (name) out.push({ path, on: call.on, how: call.how, name, at: call.at });
      }
    }
  }
  return out;
}

// src/repo/modules.ts
var MAX_LINE2 = 4e3;
var linesOf2 = (text2) => text2.split("\n").filter((l) => l.length <= MAX_LINE2);
function normalizePath(base, rel) {
  const parts = (base === "." ? [] : base.split("/")).concat(rel.split("/"));
  const out = [];
  for (const p of parts) {
    if (!p || p === ".") continue;
    if (p === "..") out.pop();
    else out.push(p);
  }
  return out.length ? out.join("/") : ".";
}
var isGradleSettings = (path) => /(^|\/)settings\.gradle(\.kts)?$/.test(path);
var withoutComment = (line) => line.replace(/(^|[^:])\/\/.*$/, "$1");
function gradleModules(text2) {
  const modules = /* @__PURE__ */ new Map();
  let including = false;
  let brackets = 0;
  for (const raw of linesOf2(text2)) {
    const line = withoutComment(raw).trim();
    const moved = /project\s*\(\s*["']:?([^"']+)["']\s*\)\.projectDir\s*=\s*.*?["']([^"']+)["']/.exec(line);
    if (moved) {
      modules.set(`:${moved[1]}`, normalizePath(".", moved[2]));
      continue;
    }
    if (/^include\b/.test(line)) {
      including = true;
      brackets = 0;
    }
    if (!including) continue;
    for (const [, name] of line.matchAll(/["']:?([\w.:/-]+)["']/g)) {
      if (modules.size < 2e3) modules.set(`:${name}`, normalizePath(".", name.replace(/:/g, "/")));
    }
    for (const c of line) brackets += c === "(" ? 1 : c === ")" ? -1 : 0;
    including = brackets > 0 || line.endsWith(",") || line === "include";
  }
  return modules;
}
var GRADLE_TEST = /^\s*(test|androidTest|jmh|integrationTest|functionalTest|benchmark)\w*\b/i;
function gradleProjectsIn(line) {
  if (GRADLE_TEST.test(line)) return [];
  const out = Array.from(
    line.matchAll(/\bproject\s*\(\s*(?:path\s*[:=]\s*)?["']:?([\w.:/-]+)["']/g),
    (m) => `:${m[1]}`
  );
  for (const [, path] of line.matchAll(/\(\s*projects\.([A-Za-z][\w.]*)/g)) {
    out.push(
      `:${path.split(".").filter((part) => part !== "dependencyProject").map((part) => part.replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase()).join(":")}`
    );
  }
  return out;
}
function gradleProjectDeps(text2) {
  return linesOf2(text2).flatMap((line) => gradleProjectsIn(withoutComment(line)));
}
function gradleProjectBlocks(text2) {
  const blocks2 = /* @__PURE__ */ new Map();
  let name = null;
  let body = [];
  let depth = 0;
  for (const raw of linesOf2(text2)) {
    const line = withoutComment(raw);
    if (name === null) {
      const start = /^\s*project\s*\(\s*["']:?([^"']+)["']\s*\)\s*\{/.exec(line);
      if (!start) continue;
      name = `:${start[1]}`;
      body = [];
      depth = 0;
    } else {
      body.push(line);
    }
    for (const c of line) {
      if (c === "{") depth++;
      else if (c === "}") depth--;
    }
    if (depth <= 0) {
      blocks2.set(name, `${blocks2.get(name) ?? ""}
${body.join("\n")}`);
      name = null;
    }
  }
  return blocks2;
}
function projectReferences(text2) {
  return linesOf2(text2).flatMap(
    (line) => Array.from(
      line.matchAll(/<ProjectReference\s+Include="([^"]+)"/g),
      (m) => m[1].replace(/\\/g, "/")
    )
  );
}
var runsOnDotnet = (text2) => /\bSdk="Microsoft\.NET\.Sdk\.(Web|Worker|BlazorWebAssembly)"/.test(text2) || /<OutputType>\s*(Exe|WinExe)\s*<\/OutputType>/i.test(text2);
var isAspireHostProject = (text2) => /Aspire\.AppHost\.Sdk|<IsAspireHost>\s*true|"Aspire\.Hosting\.AppHost"/i.test(text2);
var isAspireHost = (path) => /(^|\/)(AppHost\.cs|[^/]*AppHost\/(Program|AppHost)\.cs)$/.test(path);
var ASPIRE = [
  [/^(Azure)?Postgres|^AzurePostgresFlexible/, "postgres"],
  [/^(Azure)?SqlServer|^AzureSql/, "sqlserver"],
  [/^MySql/, "mysql"],
  [/^MongoDB/, "mongodb"],
  [/^(AzureManaged)?(Redis|Valkey|Garnet)|^AzureRedis/, "redis"],
  [/^RabbitMQ/, "rabbitmq"],
  [/^Kafka/, "kafka"],
  [/^Nats/, "nats"],
  [/^AzureServiceBus/, "servicebus"],
  [/^Elasticsearch/, "elasticsearch"],
  [/^AzureOpenAI|^OpenAI/, "openai"]
];
var MAX_STATEMENTS = 2e3;
function aspireParts(text2) {
  const parts = /* @__PURE__ */ new Map();
  const unnamed = [];
  const statements = text2.replace(/(^|[^:])\/\/[^\n]*/g, "$1").split(";").slice(0, MAX_STATEMENTS);
  for (const raw of statements) {
    if (raw.length > 2e4) continue;
    const statement = raw.replace(/\s+/g, " ").trim();
    const variable = /(?:var|\w+(?:<[^>]*>)?) (\w+) = /.exec(statement)?.[1];
    const given = Array.from(statement.matchAll(/[(,] ?(\w+)(?=[,)])/g), (m) => m[1]);
    const added = /(\w+)\s*\.Add(\w+?)(?:<([^>]*)>)?\(\s*"([^"]+)"(?:\s*,\s*"([^"]+)")?/.exec(
      statement
    );
    if (added) {
      const [, on, what, generic, name, second] = added;
      const part2 = { name, references: given };
      const project = /Projects\.(\w+)/.exec(generic ?? "")?.[1];
      if (project) part2.project = project;
      else if (second && /[/\\]/.test(second)) {
        part2.folder = second.replace(/\\/g, "/").replace(/\/[^/]+\.csproj$/, "");
      } else if (what === "Database") {
        const server = parts.get(on);
        if (server?.technology) part2.technology = server.technology;
        part2.database = second ?? name;
      } else {
        const technology = ASPIRE.find(([type]) => type.test(what))?.[1];
        if (technology) part2.technology = technology;
        else if (/^(Yarp|Container|NpmApp|NodeApp|ViteApp|PythonApp|Executable)$/.test(what))
          part2.runs = true;
      }
      if (variable) parts.set(variable, part2);
      else unnamed.push(part2);
      continue;
    }
    const later = /^(?:.*? = )?(\w+)\s*\./.exec(statement)?.[1];
    const part = later ? parts.get(later) : void 0;
    if (!part) continue;
    if (variable && /\.GetEndpoint\(/.test(statement)) parts.set(variable, part);
    else if (/^\w+\s*\.With(Reference|Environment)\(/.test(statement))
      part.references.push(...given);
  }
  const nameOf = (variable) => parts.get(variable)?.name;
  return Array.from(/* @__PURE__ */ new Set([...parts.values(), ...unnamed]), (part) => ({
    ...part,
    references: Array.from(
      new Set(part.references.map(nameOf).filter((n) => !!n && n !== part.name))
    )
  }));
}
var GO_TOOL = /^(gen|gen[-_].*|gen(?!eral)[a-z]+|.*[-_]gen|.*(check|checker|verifier|lint|linter)|import[-_].*|tools?|hack|migrate[-_].*|dev|debug|go?template|prune[-_].*|.*imports)$/;
function goPrograms(files, module) {
  const prefix = module === "." ? "" : `${module}/`;
  const found = /* @__PURE__ */ new Set();
  for (const f of files) {
    if (!f.startsWith(prefix) || !f.endsWith(".go") || f.endsWith("_test.go")) continue;
    const [top, name, ...rest] = f.slice(prefix.length).split("/");
    const program = top === "cmd" ? rest.length === 1 : /^services?$/.test(top) && rest.length > 0;
    if (program && name && !GO_TOOL.test(name)) found.add(`${prefix}${top}/${name}`);
  }
  return found.size > 1 ? Array.from(found).sort() : [];
}

// src/repo/helm.ts
var import_yaml4 = __toESM(require_dist(), 1);

// src/repo/gotemplate.ts
var import_yaml2 = __toESM(require_dist(), 1);
var TemplateError = class extends Error {
};
var BudgetError = class extends TemplateError {
};
var MAX_TEXT = 1024 * 1024;
var MAX_NESTING = 60;
var MAX_ITEMS = 2e3;
var dict = (entries = []) => {
  const d = /* @__PURE__ */ Object.create(null);
  for (const [k, v] of entries) d[k] = v;
  return d;
};
var isDict = (v) => !!v && typeof v === "object" && !Array.isArray(v) && !(v instanceof Date);
function toData(v, budget, depth = 0) {
  spend(budget, 1);
  if (depth > MAX_NESTING) return void 0;
  if (Array.isArray(v)) return v.map((x) => toData(x, budget, depth + 1));
  if (v instanceof Date) return v.toISOString();
  if (isDict(v))
    return dict(
      Object.entries(v).map(([k, x]) => [k, toData(x, budget, depth + 1)])
    );
  return v;
}
function mergeData(base, over, budget, depth = 0) {
  spend(budget, 1);
  if (over === void 0) return base;
  if (!isDict(base) || !isDict(over) || depth > MAX_NESTING) return over;
  const out = dict(Object.entries(base));
  for (const [k, v] of Object.entries(over)) {
    if (v === null) delete out[k];
    else out[k] = mergeData(out[k], v, budget, depth + 1);
  }
  return out;
}
function spend(budget, cost) {
  budget.left -= cost;
  if (budget.left < 0) throw new BudgetError("Too much to render");
}
function tokensOf(source) {
  const out = [];
  let at2 = 0;
  let trimNext = false;
  const text2 = (s, trimEnd) => {
    let t = s;
    if (trimNext) t = t.trimStart();
    if (trimEnd) t = t.trimEnd();
    if (t) out.push({ text: t });
  };
  while (at2 < source.length) {
    const open = source.indexOf("{{", at2);
    if (open < 0) break;
    let i = open + 2;
    const trimBefore = source[i] === "-" && /\s/.test(source[i + 1] ?? "");
    if (trimBefore) i++;
    text2(source.slice(at2, open), trimBefore);
    const start = i;
    let end = -1;
    while (i < source.length) {
      const c = source[i];
      if (c === '"') {
        i++;
        while (i < source.length && source[i] !== '"') i += source[i] === "\\" ? 2 : 1;
      } else if (c === "`") {
        const close = source.indexOf("`", i + 1);
        i = close < 0 ? source.length : close;
      } else if (c === "/" && source[i + 1] === "*") {
        const close = source.indexOf("*/", i + 2);
        i = close < 0 ? source.length : close + 1;
      } else if (c === "}" && source[i + 1] === "}") {
        end = i;
        break;
      }
      i++;
    }
    if (end < 0) throw new TemplateError("An action is never closed");
    trimNext = source[end - 1] === "-" && /\s/.test(source[end - 2] ?? "");
    const action = source.slice(start, trimNext ? end - 1 : end).trim();
    if (!action.startsWith("/*")) out.push({ action });
    at2 = end + 2;
  }
  text2(source.slice(at2), false);
  return out;
}
function parseTemplate(source, defines) {
  if (source.length > MAX_TEXT) throw new TemplateError("Too long");
  const tokens = tokensOf(source);
  let at2 = 0;
  const block = (depth, top = false) => {
    if (depth > MAX_NESTING) throw new TemplateError("Nested too deeply");
    const nodes = [];
    while (at2 < tokens.length) {
      const t = tokens[at2++];
      if ("text" in t) {
        nodes.push({ is: "text", text: t.text });
        continue;
      }
      const word = /^[a-z]+(?![\w.])/.exec(t.action)?.[0] ?? "";
      const rest = t.action.slice(word.length).trim();
      if (word === "end" || word === "else") {
        if (top) throw new TemplateError(`Unexpected ${word}`);
        return { nodes, end: t.action };
      }
      if (word === "if" || word === "with" || word === "range") {
        nodes.push(branch(word, rest, depth));
      } else if (word === "define" || word === "block") {
        const name = /^"([^"]*)"\s*/.exec(rest);
        if (!name) throw new TemplateError("A template without a name");
        const body = block(depth + 1);
        if (word === "define" || !defines.has(name[1])) defines.set(name[1], body.nodes);
        if (word === "block") {
          const pipe = parsePipe(rest.slice(name[0].length));
          nodes.push({ is: "template", name: name[1], pipe });
        }
      } else if (word === "template") {
        const name = /^"([^"]*)"\s*/.exec(rest);
        if (!name) throw new TemplateError("A template without a name");
        const arg = rest.slice(name[0].length);
        nodes.push({ is: "template", name: name[1], pipe: arg ? parsePipe(arg) : null });
      } else if ((word === "break" || word === "continue") && !rest) {
        nodes.push({ is: word });
      } else if (t.action) {
        nodes.push({ is: "out", pipe: parsePipe(t.action) });
      }
    }
    if (!top) throw new TemplateError("A block is never ended");
    return { nodes, end: "" };
  };
  const branch = (is, rest, depth) => {
    const node = { is, pipe: parsePipe(rest), then: [], otherwise: [] };
    const body = block(depth + 1);
    node.then = body.nodes;
    if (body.end.startsWith("else")) {
      const more = /^else\s+(if|with)\b\s*/.exec(body.end);
      if (more) {
        const kind = more[1];
        node.otherwise = [branch(kind, body.end.slice(more[0].length), depth + 1)];
      } else {
        node.otherwise = block(depth + 1).nodes;
      }
    }
    return node;
  };
  return block(0, true).nodes;
}
function parsePipe(source) {
  let i = 0;
  const spaces = () => {
    while (i < source.length && /\s/.test(source[i])) i++;
  };
  const ident = () => {
    const from = i;
    while (i < source.length && /\w/.test(source[i])) i++;
    return source.slice(from, i);
  };
  const fields = () => {
    const path = [];
    while (source[i] === "." && /\w/.test(source[i + 1] ?? "")) {
      i++;
      path.push(ident());
    }
    return path;
  };
  const pipeline = (depth) => {
    if (depth > MAX_NESTING) throw new TemplateError("Nested too deeply");
    const pipe2 = { vars: [], declares: false, commands: [] };
    spaces();
    const assign = /^(\$\w*)(?:\s*,\s*(\$\w*))?\s*(:?=)(?!=)/.exec(source.slice(i, i + 200));
    if (assign) {
      pipe2.vars = [assign[1], ...assign[2] ? [assign[2]] : []];
      pipe2.declares = assign[3] === ":=";
      i += assign[0].length;
    }
    let command = [];
    for (; ; ) {
      spaces();
      const c = source[i];
      if (c === void 0 || c === ")") {
        if (command.length) pipe2.commands.push(command);
        else throw new TemplateError("An empty expression");
        return pipe2;
      }
      if (c === "|") {
        i++;
        if (!command.length) throw new TemplateError("An empty expression");
        pipe2.commands.push(command);
        command = [];
      } else command.push(operand(depth));
    }
  };
  const operand = (depth) => {
    const c = source[i];
    if (c === "(") {
      i++;
      const pipe2 = pipeline(depth + 1);
      if (source[i] !== ")") throw new TemplateError("A parenthesis is never closed");
      i++;
      return { is: "sub", pipe: pipe2, path: fields() };
    }
    if (c === '"') {
      const from = i++;
      while (i < source.length && source[i] !== '"') i += source[i] === "\\" ? 2 : 1;
      i++;
      try {
        return { is: "value", value: JSON.parse(source.slice(from, i)) };
      } catch {
        return { is: "value", value: source.slice(from + 1, i - 1) };
      }
    }
    if (c === "`") {
      const close = source.indexOf("`", i + 1);
      if (close < 0) throw new TemplateError("A string is never closed");
      const value = source.slice(i + 1, close);
      i = close + 1;
      return { is: "value", value };
    }
    if (c === "$") {
      i++;
      const name2 = `$${ident()}`;
      return { is: "var", name: name2, path: fields() };
    }
    if (c === ".") {
      if (/\w/.test(source[i + 1] ?? "")) return { is: "dot", path: fields() };
      i++;
      return { is: "dot", path: [] };
    }
    const number = /^[-+]?\d[\d_]*(\.\d+)?/.exec(source.slice(i, i + 40));
    if (number) {
      i += number[0].length;
      return { is: "value", value: Number(number[0].replace(/_/g, "")) };
    }
    const name = ident();
    if (name === "true" || name === "false") return { is: "value", value: name === "true" };
    if (name === "nil") return { is: "value", value: void 0 };
    if (!name) throw new TemplateError(`Unexpected ${c}`);
    return { is: "func", name };
  };
  const pipe = pipeline(0);
  if (i < source.length) throw new TemplateError("Unexpected )");
  return pipe;
}
var truthy = (v) => Array.isArray(v) ? v.length > 0 : isDict(v) ? Object.keys(v).length > 0 : !!v;
function toText(v) {
  if (v === void 0 || v === null || typeof v === "function") return "";
  if (typeof v === "string") return v;
  if (Array.isArray(v))
    return `[${v.map((x) => typeof x === "object" ? "\u2026" : toText(x)).join(" ")}]`;
  if (isDict(v)) return `map[${Object.keys(v).sort().join(" ")}]`;
  return String(v);
}
var Scope = class {
  constructor(parent) {
    this.parent = parent;
  }
  vars = /* @__PURE__ */ new Map();
  get(name) {
    return this.vars.has(name) ? this.vars.get(name) : this.parent?.get(name);
  }
  declare(name, value) {
    this.vars.set(name, value);
  }
  assign(name, value) {
    if (this.vars.has(name) || !this.parent) this.vars.set(name, value);
    else this.parent.assign(name, value);
  }
};
var BREAK = /* @__PURE__ */ Symbol("break");
var CONTINUE = /* @__PURE__ */ Symbol("continue");
var Renderer = class {
  constructor(defines, budget) {
    this.defines = defines;
    this.budget = budget;
  }
  depth = 0;
  render(nodes, data) {
    const scope = new Scope(null);
    scope.declare("$", data);
    const out = [];
    this.run(nodes, data, scope, out);
    return out.join("");
  }
  run(nodes, dot, scope, out) {
    const print = (s) => {
      spend(this.budget, s.length / 32);
      out.push(s);
    };
    for (const node of nodes) {
      spend(this.budget, 1);
      switch (node.is) {
        case "text":
          print(node.text);
          break;
        case "out": {
          const v = this.pipe(node.pipe, dot, scope);
          if (node.pipe.vars.length === 0) print(toText(v));
          else if (node.pipe.declares) scope.declare(node.pipe.vars[0], v);
          else scope.assign(node.pipe.vars[0], v);
          break;
        }
        case "if":
        case "with": {
          const inner = new Scope(scope);
          const v = this.pipe(node.pipe, dot, scope);
          if (node.pipe.vars[0]) inner.declare(node.pipe.vars[0], v);
          const yes = truthy(v);
          const stop = this.run(
            yes ? node.then : node.otherwise,
            yes && node.is === "with" ? v : dot,
            inner,
            out
          );
          if (stop) return stop;
          break;
        }
        case "range": {
          const v = this.pipe(node.pipe, dot, scope);
          const items = Array.isArray(v) ? v.map((x, i) => [i, x]) : isDict(v) ? Object.keys(v).sort().map((k) => [k, v[k]]) : typeof v === "number" ? Array.from({ length: Math.min(Math.max(0, v), MAX_ITEMS) }, (_, i) => [i, i]) : [];
          if (items.length === 0) {
            const stop = this.run(node.otherwise, dot, new Scope(scope), out);
            if (stop) return stop;
          }
          for (const [key, value] of items) {
            const inner = new Scope(scope);
            const { vars } = node.pipe;
            if (vars.length === 2) inner.declare(vars[0], key);
            if (vars.length > 0) inner.declare(vars[vars.length - 1], value);
            if (this.run(node.then, value, inner, out) === BREAK) break;
          }
          break;
        }
        case "template":
          print(this.include(node.name, node.pipe ? this.pipe(node.pipe, dot, scope) : void 0));
          break;
        case "break":
          return BREAK;
        case "continue":
          return CONTINUE;
      }
    }
  }
  include(name, data) {
    const nodes = this.defines.get(name);
    if (!nodes) return "";
    return this.nested(() => this.render(nodes, data));
  }
  nested(run) {
    if (++this.depth > MAX_NESTING) throw new TemplateError("Templates include each other");
    try {
      return run();
    } finally {
      this.depth--;
    }
  }
  pipe(pipe, dot, scope) {
    let value;
    pipe.commands.forEach((command, n) => {
      value = this.command(command, dot, scope, n === 0 ? [] : [value]);
    });
    return value;
  }
  command(command, dot, scope, piped) {
    spend(this.budget, 1);
    const [first, ...rest] = command;
    if (first.is === "func") {
      if (first.name === "and" || first.name === "or") {
        let v2;
        for (const arg of rest) {
          v2 = this.operand(arg, dot, scope);
          if (truthy(v2) === (first.name === "or")) return v2;
        }
        return piped.length ? piped[0] : v2;
      }
      const args = [...rest.map((a) => this.operand(a, dot, scope)), ...piped];
      return this.call(first.name, args);
    }
    const v = this.operand(first, dot, scope);
    if (typeof v === "function") {
      const args = [...rest.map((a) => this.operand(a, dot, scope)), ...piped];
      return v(...args);
    }
    return v;
  }
  operand(e, dot, scope) {
    switch (e.is) {
      case "value":
        return e.value;
      case "dot":
        return at(dot, e.path);
      case "var":
        return at(scope.get(e.name), e.path);
      case "func":
        return this.call(e.name, []);
      case "sub":
        return at(
          this.nested(() => this.pipe(e.pipe, dot, scope)),
          e.path
        );
    }
  }
  call(name, args) {
    if (name === "include") return this.include(toText(args[0]), args[1]);
    if (name === "tpl") {
      const source = toText(args[0]);
      if (!source.includes("{{")) return source;
      spend(this.budget, source.length / 8);
      return this.nested(() => this.render(parseTemplate(source, this.defines), args[1]));
    }
    const fn = Object.hasOwn(FUNCTIONS, name) ? FUNCTIONS[name] : null;
    if (!fn) return void 0;
    spend(
      this.budget,
      args.reduce((n, a) => n + sizeOf(a), 0)
    );
    const v = fn(...args);
    if (typeof v === "string" && v.length > MAX_TEXT) throw new TemplateError("Too long");
    spend(this.budget, sizeOf(v));
    return v;
  }
};
var sizeOf = (v) => typeof v === "string" ? v.length / 32 : Array.isArray(v) ? v.length / 4 : 1;
function at(v, path) {
  let value = v;
  for (const key of path) {
    if (!isDict(value) || !Object.hasOwn(value, key)) return void 0;
    value = value[key];
  }
  return value;
}
var num = (v) => {
  const n = typeof v === "number" ? v : typeof v === "boolean" ? Number(v) : parseFloat(toText(v));
  return Number.isFinite(n) ? n : 0;
};
var arr = (v) => Array.isArray(v) ? v : [];
var map = (v) => isDict(v) ? v : dict();
var same = (a, b) => a === b || (a ?? void 0) === void 0 && (b ?? void 0) === void 0;
var quoted = (v) => JSON.stringify(toText(v));
var pad = (n, s) => {
  const by = " ".repeat(Math.min(Math.max(0, num(n)), 200));
  const lines = s.split("\n");
  if (lines.length * by.length + s.length > MAX_TEXT) throw new TemplateError("Too long");
  return lines.map((l) => by + l).join("\n");
};
function spelledOut(v, left = { left: 2e4 }, depth = 0) {
  if (--left.left < 0 || depth > MAX_NESTING) throw new TemplateError("Too long");
  if (Array.isArray(v)) return v.map((x) => spelledOut(x, left, depth + 1));
  if (isDict(v)) {
    return dict(
      Object.keys(v).sort().map((k) => [k, spelledOut(v[k], left, depth + 1)])
    );
  }
  if (typeof v === "string" && (left.left -= v.length / 64) < 0)
    throw new TemplateError("Too long");
  return v === void 0 || typeof v === "function" ? null : v;
}
var yamlOf = (v) => (0, import_yaml2.stringify)(spelledOut(v), { lineWidth: 0, aliasDuplicateObjects: false }).trimEnd();
var jsonOf = (v) => JSON.stringify(spelledOut(v));
function fromYaml(v) {
  try {
    const parsed = (0, import_yaml2.parse)(toText(v), {
      maxAliasCount: 20,
      prettyErrors: false,
      logLevel: "error"
    });
    return toData(parsed, { left: 2e4 }) ?? dict();
  } catch {
    return dict();
  }
}
function copy(v) {
  return toData(v, { left: 2e4 });
}
function filled(a, b) {
  return mergeData(copy(b), a, { left: 2e4 });
}
function printf(format, ...args) {
  let n = 0;
  return toText(format).replace(
    /%[-+# 0]{0,5}\d{0,3}(?:\.(\d{1,2}))?([a-zA-Z%])/g,
    (_, p, verb) => {
      if (verb === "%") return "%";
      const v = args[n++];
      if (verb === "q") return quoted(v);
      if (verb === "d") return String(Math.trunc(num(v)));
      if (verb === "f") return num(v).toFixed(p === void 0 ? 6 : Number(p));
      return toText(v);
    }
  );
}
var compare = (a, b) => typeof a === "string" && typeof b === "string" ? a < b ? -1 : a > b ? 1 : 0 : num(a) - num(b);
function semverCompare(constraint, version) {
  const m = /^\s*([<>=^~!]*)\s*v?(\d+)(?:\.(\d+))?/.exec(toText(constraint));
  const v = /v?(\d+)(?:\.(\d+))?/.exec(toText(version));
  if (!m || !v) return true;
  const d = Number(v[1]) - Number(m[2]) || Number(v[2] ?? 0) - Number(m[3] ?? 0);
  if (m[1] === "<") return d < 0;
  if (m[1] === "<=") return d <= 0;
  if (m[1] === ">") return d > 0;
  if (m[1] === "!=") return d !== 0;
  return m[1] === "" || m[1] === "=" || m[1] === "~" ? d === 0 : d >= 0;
}
var until = (from, to, step) => {
  const out = [];
  if (step === 0) return out;
  for (let i = from; step > 0 ? i < to : i > to; i += step) {
    if (out.push(i) >= MAX_ITEMS) break;
  }
  return out;
};
var kindOf = (v) => v === void 0 || v === null ? "invalid" : Array.isArray(v) ? "slice" : isDict(v) ? "map" : typeof v === "boolean" ? "bool" : typeof v === "number" ? "float64" : "string";
var words = (v) => toText(v).replace(/([a-z0-9])([A-Z])/g, "$1 $2").split(/[^A-Za-z0-9]+/).filter(Boolean);
var slice = (v, from, to) => {
  const s = Array.isArray(v) ? v : toText(v);
  return s.slice(num(from), to === void 0 ? void 0 : num(to));
};
var keep = (d, wanted) => dict(Object.entries(map(d)).filter(([k]) => wanted(k)));
var text = (f) => (v) => f(toText(v));
var either = (v, yes, no) => truthy(v) ? yes : no;
var FUNCTIONS = {
  // Text
  quote: (...v) => v.filter((x) => (x ?? void 0) !== void 0).map(quoted).join(" "),
  squote: (...v) => v.map((x) => `'${toText(x)}'`).join(" "),
  toString: toText,
  print: (...v) => v.map(toText).join(""),
  println: (...v) => `${v.map(toText).join(" ")}
`,
  printf,
  cat: (...v) => v.map(toText).join(" "),
  trim: text((s) => s.trim()),
  trimAll: (c, s) => {
    const cut = toText(c);
    let t = toText(s);
    while (t && cut.includes(t[0])) t = t.slice(1);
    while (t && cut.includes(t[t.length - 1])) t = t.slice(0, -1);
    return t;
  },
  trimSuffix: (x, s) => {
    const [cut, t] = [toText(x), toText(s)];
    return cut && t.endsWith(cut) ? t.slice(0, -cut.length) : t;
  },
  trimPrefix: (x, s) => {
    const [cut, t] = [toText(x), toText(s)];
    return cut && t.startsWith(cut) ? t.slice(cut.length) : t;
  },
  trunc: (n, s) => num(n) < 0 ? toText(s).slice(num(n)) : toText(s).slice(0, num(n)),
  upper: text((s) => s.toUpperCase()),
  lower: text((s) => s.toLowerCase()),
  title: text((s) => s.replace(/\b[a-z]/g, (c) => c.toUpperCase())),
  nospace: text((s) => s.replace(/\s+/g, "")),
  snakecase: (v) => words(v).join("_").toLowerCase(),
  kebabcase: (v) => words(v).join("-").toLowerCase(),
  camelcase: (v) => words(v).map((w) => w[0].toUpperCase() + w.slice(1)).join(""),
  replace: (from, to, s) => {
    const [a, b, t] = [toText(from), toText(to), toText(s)];
    if (!a || t.length * Math.max(1, b.length) > MAX_TEXT * 4) return t;
    return t.split(a).join(b);
  },
  contains: (x, s) => toText(s).includes(toText(x)),
  hasPrefix: (x, s) => toText(s).startsWith(toText(x)),
  hasSuffix: (x, s) => toText(s).endsWith(toText(x)),
  substr: (from, to, s) => toText(s).slice(num(from), num(to) < 0 ? void 0 : num(to)),
  indent: (n, s) => pad(n, toText(s)),
  nindent: (n, s) => `
${pad(n, toText(s))}`,
  split: (sep, s) => dict(
    toText(s).split(toText(sep)).map((p, i) => [`_${i}`, p])
  ),
  splitList: (sep, s) => toText(s).split(toText(sep)),
  join: (sep, v) => Array.isArray(v) ? v.map(toText).join(toText(sep)) : toText(v),
  // Patterns aren't run: they could be made to take forever
  regexMatch: () => false,
  regexReplaceAll: (_p, s) => toText(s),
  regexReplaceAllLiteral: (_p, s) => toText(s),
  b64enc: () => "",
  b64dec: toText,
  sha256sum: () => "checksum",
  sha1sum: () => "checksum",
  randAlphaNum: () => "random",
  randAlpha: () => "random",
  uuidv4: () => "random",
  // Data
  toYaml: yamlOf,
  toYamlPretty: yamlOf,
  toJson: jsonOf,
  toRawJson: jsonOf,
  toPrettyJson: jsonOf,
  fromYaml,
  fromYamlArray: (v) => arr(fromYaml(v)),
  fromJson: fromYaml,
  fromJsonArray: (v) => arr(fromYaml(v)),
  dict: (...kv) => dict(until(0, kv.length, 2).map((i) => [toText(kv[i]), kv[i + 1]])),
  get: (d, k) => at(d, [toText(k)]) ?? "",
  set: (d, k, v) => {
    if (isDict(d)) d[toText(k)] = v;
    return d;
  },
  unset: (d, k) => {
    if (isDict(d)) delete d[toText(k)];
    return d;
  },
  hasKey: (d, k) => isDict(d) && Object.hasOwn(d, toText(k)),
  keys: (...ds) => ds.flatMap((d) => Object.keys(map(d))),
  values: (d) => Object.values(map(d)),
  pick: (d, ...ks) => keep(d, (k) => ks.includes(k)),
  omit: (d, ...ks) => keep(d, (k) => !ks.includes(k)),
  pluck: (k, ...ds) => ds.map((d) => at(d, [toText(k)])).filter((v) => v !== void 0),
  dig: (...args) => {
    const from = args.pop();
    const otherwise = args.pop();
    return at(from, args.map(toText)) ?? otherwise;
  },
  merge: (...ds) => ds.reduce((a, b) => filled(a, b)),
  mergeOverwrite: (...ds) => ds.reduce((a, b) => filled(b, a)),
  deepCopy: copy,
  list: (...v) => v,
  tuple: (...v) => v,
  first: (v) => arr(v)[0],
  last: (v) => arr(v).at(-1),
  rest: (v) => arr(v).slice(1),
  initial: (v) => arr(v).slice(0, -1),
  append: (v, x) => [...arr(v).slice(0, MAX_ITEMS), x],
  prepend: (v, x) => [x, ...arr(v).slice(0, MAX_ITEMS)],
  concat: (...vs) => vs.flatMap(arr).slice(0, MAX_ITEMS),
  uniq: (v) => Array.from(new Set(arr(v))),
  compact: (v) => arr(v).filter(truthy),
  reverse: (v) => arr(v).slice().reverse(),
  without: (v, ...xs) => arr(v).filter((x) => !xs.includes(x)),
  has: (x, v) => arr(v).includes(x),
  sortAlpha: (v) => arr(v).map(toText).sort(),
  slice,
  mustSlice: slice,
  index: (v, ...keys) => keys.reduce(
    (x, k) => Array.isArray(x) ? x[num(k)] : at(x, [toText(k)]),
    v
  ),
  len: (v) => isDict(v) ? Object.keys(v).length : Array.isArray(v) ? v.length : toText(v).length,
  until: (n) => until(0, num(n), 1),
  untilStep: (a, b, s) => until(num(a), num(b), num(s)),
  lookup: () => dict(),
  // Logic and numbers
  default: (d, v) => either(v, v, d),
  required: (_message, v) => v,
  fail: (message) => {
    throw new TemplateError(toText(message));
  },
  coalesce: (...v) => v.find(truthy),
  ternary: (yes, no, v) => either(v, yes, no),
  empty: (v) => !truthy(v),
  not: (v) => !truthy(v),
  eq: (a, ...bs) => bs.some((b) => same(a, b)),
  ne: (a, b) => !same(a, b),
  lt: (a, b) => compare(a, b) < 0,
  le: (a, b) => compare(a, b) <= 0,
  gt: (a, b) => compare(a, b) > 0,
  ge: (a, b) => compare(a, b) >= 0,
  int: (v) => Math.trunc(num(v)),
  int64: (v) => Math.trunc(num(v)),
  float64: num,
  atoi: (v) => Math.trunc(num(v)),
  add: (...v) => v.reduce((a, b) => a + num(b), 0),
  add1: (v) => num(v) + 1,
  sub: (a, b) => num(a) - num(b),
  mul: (...v) => v.reduce((a, b) => a * num(b), 1),
  div: (a, b) => num(b) ? Math.trunc(num(a) / num(b)) : 0,
  mod: (a, b) => num(b) ? num(a) % num(b) : 0,
  max: (...v) => Math.max(...v.map(num)),
  min: (...v) => Math.min(...v.map(num)),
  floor: (v) => Math.floor(num(v)),
  ceil: (v) => Math.ceil(num(v)),
  round: (v) => Math.round(num(v)),
  kindOf,
  kindIs: (k, v) => kindOf(v) === toText(k) || k === "int" && typeof v === "number",
  typeOf: kindOf,
  typeIs: (k, v) => kindOf(v) === toText(k),
  semverCompare,
  now: () => "",
  date: () => ""
};
for (const name of ["toYaml", "toJson", "fromYaml", "fromJson", "merge", "mergeOverwrite"]) {
  FUNCTIONS[`must${name[0].toUpperCase()}${name.slice(1)}`] = FUNCTIONS[name];
}

// src/repo/wiring.ts
var import_yaml3 = __toESM(require_dist(), 1);
var MAX_ENTRIES = 500;
var MAX_VALUE = 2e3;
var yamlOptions = { maxAliasCount: 20, prettyErrors: false, logLevel: "error" };
var record = (v) => v && typeof v === "object" && !Array.isArray(v) ? v : null;
var list = (v) => Array.isArray(v) ? v.slice(0, MAX_ENTRIES) : [];
var scalar = (v) => typeof v === "string" ? v.slice(0, MAX_VALUE) : typeof v === "number" || typeof v === "boolean" ? String(v) : null;
var withDefaults = (value) => value.replace(/\$\{\w{1,100}:?-([^${}]{0,500})\}/g, (_, fallback) => fallback);
function composeEnv(v) {
  const out = [];
  const map2 = record(v);
  if (map2) {
    for (const [name, value] of Object.entries(map2).slice(0, MAX_ENTRIES)) {
      const s = value === null ? "" : scalar(value);
      if (s !== null) out.push({ name, value: withDefaults(s) });
    }
    return out;
  }
  for (const item of list(v)) {
    const s = scalar(item);
    const eq = s?.indexOf("=") ?? -1;
    if (s && eq > 0) out.push({ name: s.slice(0, eq), value: withDefaults(s.slice(eq + 1)) });
    else if (s && /^\w+$/.test(s)) out.push({ name: s, value: "" });
  }
  return out;
}
var MAX_MERGED = 2e5;
function mergeReader() {
  const done = /* @__PURE__ */ new Map();
  let left = MAX_MERGED;
  const read = (v) => {
    const map2 = record(v);
    if (!map2 || !("<<" in map2)) return map2;
    const known = done.get(map2);
    if (known) return known;
    const { "<<": from, ...own } = map2;
    done.set(map2, own);
    const all = {};
    for (const source of (Array.isArray(from) ? from : [from]).slice(0, 100).reverse()) {
      const settings = read(source) ?? {};
      left -= Object.keys(settings).length;
      if (left > 0) Object.assign(all, settings);
    }
    Object.assign(all, own);
    done.set(map2, all);
    return all;
  };
  return read;
}
function composeWorkloads(text2, file) {
  let doc;
  try {
    doc = (0, import_yaml3.parse)(text2, { ...yamlOptions, maxAliasCount: 2e4 });
  } catch {
    return [];
  }
  const merged = mergeReader();
  const services = merged(record(doc)?.services);
  if (!services) return [];
  const out = [];
  for (const [name, raw] of Object.entries(services).slice(0, MAX_ENTRIES)) {
    const s = merged(raw) ?? {};
    const build = merged(s.build);
    const needs = merged(s.depends_on);
    const dependsOn = needs ? Object.keys(needs) : list(s.depends_on).map(scalar).filter((d) => !!d);
    const image = scalar(s.image);
    const dockerfile = scalar(build?.dockerfile);
    const base = merged(s.extends);
    const from = scalar(base?.service);
    out.push({
      name,
      aliases: [],
      image: image && withDefaults(image),
      build: scalar(s.build) ?? (build ? scalar(build.context) ?? "." : null),
      ...from ? { extends: { file: scalar(base?.file), service: from } } : {},
      ...dockerfile && !dockerfile.includes("$") ? { dockerfile } : {},
      env: composeEnv(merged(s.environment) ?? s.environment),
      dependsOn,
      file
    });
  }
  return out;
}
function envPairsOf(v) {
  if (Array.isArray(v)) return containerEnv(v, () => null);
  const out = [];
  for (const [name, value] of Object.entries(record(v) ?? {}).slice(0, MAX_ENTRIES)) {
    const s = scalar(value) ?? scalar(record(value)?.value);
    if (s !== null) out.push({ name, value: s });
  }
  return out;
}
function containerEnv(env, lookUp) {
  const out = [];
  for (const e of list(env)) {
    const pair = record(e);
    const name = scalar(pair?.name);
    if (!name) continue;
    const from = record(pair?.valueFrom);
    const ref = record(from?.configMapKeyRef) ?? record(from?.secretKeyRef);
    const value = scalar(pair?.value) ?? (ref ? lookUp(scalar(ref.name) ?? "", scalar(ref.key) ?? "") ?? "" : null);
    if (value !== null) out.push({ name, value });
  }
  return out;
}
var WORKLOAD_KINDS = ["Deployment", "StatefulSet", "DaemonSet", "Job", "CronJob", "Rollout"];
function manifestWorkloads(files) {
  const docs = [];
  for (const { text: text2, file } of files) {
    try {
      for (const d of (0, import_yaml3.parseAllDocuments)(text2, yamlOptions).slice(0, MAX_ENTRIES)) {
        const doc = d.errors.length ? null : record(d.toJS({ maxAliasCount: 20 }));
        if (doc?.kind === "List")
          for (const item of list(doc.items)) docs.push({ doc: record(item) ?? {}, file });
        else if (doc) docs.push({ doc, file });
      }
    } catch {
    }
  }
  const maps = /* @__PURE__ */ new Map();
  const services = [];
  const found = [];
  for (const { doc: d, file } of docs) {
    const kind = scalar(d.kind);
    const name = scalar(record(d.metadata)?.name);
    if (!kind || !name) continue;
    if (kind === "ConfigMap" || kind === "Secret") {
      const pairs = composeEnv(kind === "Secret" ? d.stringData : d.data);
      maps.set(name, [...maps.get(name) ?? [], ...pairs]);
      continue;
    }
    if (kind === "Service") {
      services.push({ name, selector: record(record(d.spec)?.selector) ?? {} });
      continue;
    }
    if (!WORKLOAD_KINDS.includes(kind)) continue;
    const podSpec = kind === "CronJob" ? record(record(record(record(d.spec)?.jobTemplate)?.spec)?.template) : record(record(d.spec)?.template);
    const labels = record(record(podSpec?.metadata)?.labels) ?? {};
    const containers = list(record(podSpec?.spec)?.containers).map(record).filter((c) => !!c);
    const image = containers.map((c) => scalar(c.image)).find((i) => i !== null) ?? null;
    found.push({
      workload: {
        name,
        aliases: [],
        image,
        build: null,
        env: [],
        dependsOn: [],
        file,
        deployed: true
      },
      labels,
      pods: containers
    });
  }
  const lookUp = (map2, key) => maps.get(map2)?.find((p) => p.name === key)?.value ?? null;
  for (const { workload: workload2, labels, pods } of found) {
    for (const c of pods.map(record)) {
      workload2.env.push(...containerEnv(c?.env, lookUp));
      for (const from of list(c?.envFrom).map(record)) {
        const ref = scalar(record(from?.configMapRef ?? from?.secretRef)?.name);
        workload2.env.push(...ref && maps.get(ref) || []);
      }
    }
    for (const s of services) {
      const keys = Object.keys(s.selector);
      if (keys.length && keys.every((k) => labels[k] === s.selector[k]) && s.name !== workload2.name) {
        workload2.aliases.push(s.name);
      }
    }
  }
  return found.map((f) => f.workload);
}
function dotenvPairs(text2) {
  const out = [];
  for (const raw of text2.split("\n").slice(0, 5e3)) {
    if (raw.length > MAX_VALUE) continue;
    const line = raw.trim().replace(/^export\s+/, "");
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq <= 0) continue;
    const name = line.slice(0, eq).trim();
    const value = line.slice(eq + 1).trim().replace(/^["']|["']$/g, "");
    if (/^[A-Za-z_][A-Za-z0-9_.-]*$/.test(name)) out.push({ name, value });
  }
  return out.slice(0, MAX_ENTRIES);
}
function springPairs(base, text2) {
  const flat = [];
  const add = (key, value) => {
    if (flat.length >= MAX_ENTRIES) return;
    flat.push({
      name: key.toUpperCase().replace(/[.\-[\]]+/g, "_").replace(/_+$/, ""),
      value: resolvePlaceholder(value)
    });
  };
  if (base.endsWith(".properties")) {
    for (const raw of text2.split("\n").slice(0, 5e3)) {
      if (raw.length > MAX_VALUE) continue;
      const line = raw.trim();
      if (!line || line.startsWith("#") || line.startsWith("!")) continue;
      const m = /^([\w.\-[\]]+)\s*[=:]\s*(.*)$/.exec(line);
      if (m) add(m[1], m[2]);
    }
    return flat;
  }
  let docs;
  try {
    docs = (0, import_yaml3.parseAllDocuments)(text2, yamlOptions).slice(0, 20).map((d) => d.errors.length ? null : d.toJS({ maxAliasCount: 20 }));
  } catch {
    return flat;
  }
  const walk2 = (prefix, v, depth) => {
    if (depth > 12 || flat.length >= MAX_ENTRIES) return;
    const map2 = record(v);
    if (map2) {
      for (const [k, child] of Object.entries(map2))
        walk2(prefix ? `${prefix}.${k}` : k, child, depth + 1);
      return;
    }
    if (Array.isArray(v)) {
      v.slice(0, 50).forEach((child, i) => walk2(`${prefix}[${i}]`, child, depth + 1));
      return;
    }
    const s = scalar(v);
    if (s !== null && prefix) add(prefix, s);
  };
  for (const doc of docs) walk2("", doc, 0);
  return flat;
}
function resolvePlaceholder(value) {
  const m = /^\$\{([\w.-]+)(?::([^}]*))?\}$/.exec(value.trim());
  if (!m) return value.trim();
  return m[2] !== void 0 ? m[2] : m[1];
}
var inCluster = (host) => /^([a-z0-9-]+)\.[a-z0-9-]+\.svc(\.|$)/.exec(host)?.[1] ?? host;
function hostsIn(value) {
  const hosts = [];
  for (const part of value.split(",").slice(0, 20)) {
    const v = part.trim().replace(/^jdbc:/, "");
    const url = /^[a-z][a-z0-9+.-]*:\/\/(?:[^@/\s]*@)?([A-Za-z0-9.-]+)/i.exec(v);
    if (url) {
      hosts.push(inCluster(url[1].toLowerCase()));
      continue;
    }
    const hostPort = /^([A-Za-z][A-Za-z0-9.-]*):\d{2,5}$/.exec(v);
    if (hostPort) hosts.push(inCluster(hostPort[1].toLowerCase()));
  }
  return hosts;
}
function databaseIn(value) {
  const v = value.trim().replace(/^jdbc:/, "");
  const m = /^[a-z][a-z0-9+.-]*:\/\/[^/\s?]+\/([A-Za-z0-9_-]{1,63})(?:[?#].*)?$/i.exec(v);
  return m ? m[1] : null;
}

// src/repo/helm.ts
var UNINTERESTING = /(hpa|autoscal|ingress|serviceaccount|pdb|disruption|networkpolic|servicemonitor|podmonitor|prometheus|grafana|role|rbac|certificate|issuer|virtualservice|destinationrule|gateway|httproute|pvc|persistentvolume|storageclass|namespace|podsecurity|psp|limitrange|quota|crd)[\w-]*\.ya?ml$/i;
var PRODUCTION = /^values[-.](prod|production|live)\.ya?ml$/;
var isChartFile = (path) => /(^|\/)Chart\.ya?ml$/.test(path);
function isHelmFile(path) {
  const base = path.split("/").pop() ?? "";
  return isChartFile(path) || /^values\.ya?ml$/.test(base) || PRODUCTION.test(base) || /(^|\/)templates\//.test(path) && /\.(ya?ml|tpl)$/.test(base) && !/(^|\/)templates\/tests\//.test(path) && !UNINTERESTING.test(base);
}
var BUDGET = 3e6;
var MAX_CHARTS = 100;
var MAX_LEVELS = 5;
var str2 = (v) => typeof v === "string" ? v : "";
var dirOf = (path) => path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : ".";
var inside = (dir, path) => dir === "." || path.startsWith(`${dir}/`);
function resolvePath(dir, to) {
  const parts = dir === "." ? [] : dir.split("/");
  for (const p of to.split("/")) {
    if (p === "..") parts.pop();
    else if (p && p !== ".") parts.push(p);
  }
  return parts.join("/") || ".";
}
function helmWorkloads(files, read, isTechnology) {
  const budget = { left: BUDGET };
  const data = (path) => {
    try {
      const text2 = path && read(path);
      if (!text2) return dict();
      const parsed = (0, import_yaml4.parse)(text2, {
        maxAliasCount: 20,
        prettyErrors: false,
        logLevel: "error"
      });
      const v = toData(parsed, budget);
      return isDict(v) ? v : dict();
    } catch (err) {
      if (err instanceof BudgetError) throw err;
      return dict();
    }
  };
  const out = [];
  let complete = files.filter(isChartFile).length <= MAX_CHARTS;
  try {
    const charts = /* @__PURE__ */ new Map();
    for (const f of files.filter(isChartFile).slice(0, MAX_CHARTS)) {
      const meta = data(f);
      const dir = dirOf(f);
      const own = data([`${dir}/requirements.yaml`].find((r) => files.includes(r)));
      const listed = meta.dependencies ?? own.dependencies;
      charts.set(dir, {
        dir,
        name: str2(meta.name) || dir.split("/").pop(),
        library: meta.type === "library",
        meta,
        dependencies: (Array.isArray(listed) ? listed : []).filter(isDict).map((d) => ({
          name: str2(d.name),
          repository: str2(d.repository),
          ...str2(d.alias) ? { alias: str2(d.alias) } : {},
          ...str2(d.condition) ? { condition: str2(d.condition) } : {}
        }))
      });
    }
    const deepest = Array.from(charts.keys()).sort((a, b) => b.length - a.length);
    const filesOf = /* @__PURE__ */ new Map();
    for (const f of files) {
      const dir = deepest.find((d) => inside(d, f));
      if (dir !== void 0) filesOf.set(dir, [...filesOf.get(dir) ?? [], f]);
    }
    const localOf = (chart, d) => (d.repository.startsWith("file://") ? charts.get(resolvePath(chart.dir, d.repository.slice("file://".length))) : void 0) ?? charts.get(chart.dir === "." ? `charts/${d.name}` : `${chart.dir}/charts/${d.name}`);
    const partsOf = (chart) => {
      const parts = chart.dependencies.map((d) => ({ ...d, chart: localOf(chart, d) }));
      const listed = new Set(parts.map((p) => p.chart?.dir));
      const folder = chart.dir === "." ? "charts" : `${chart.dir}/charts`;
      for (const c of charts.values()) {
        if (dirOf(c.dir) === folder && !listed.has(c.dir))
          parts.push({ name: c.dir.split("/").pop(), repository: "", chart: c });
      }
      return parts;
    };
    const brought = /* @__PURE__ */ new Set();
    for (const c of charts.values())
      for (const p of partsOf(c)) if (p.chart && p.chart !== c) brought.add(p.chart.dir);
    const valuesOf = (chart) => {
      const own = filesOf.get(chart.dir) ?? [];
      const at2 = (test) => own.find((f) => dirOf(f) === chart.dir && test(f.split("/").pop()));
      return mergeData(
        data(at2((b) => /^values\.ya?ml$/.test(b))),
        data(at2((b) => PRODUCTION.test(b))),
        budget
      );
    };
    const deploy = (chart, given, release, as, level) => {
      const values = mergeData(valuesOf(chart), given, budget);
      const parts = level < MAX_LEVELS ? partsOf(chart) : [];
      const enabled = (p) => {
        const key = p.alias ?? p.name;
        const paths = (p.condition ?? `${key}.enabled`).split(",").map((c) => c.trim().split("."));
        for (const path of paths) {
          const v = path.reduce((x, k) => isDict(x) ? x[k] : void 0, values);
          if (v !== void 0) return truthy(v);
        }
        return true;
      };
      const needs = [];
      for (const p of parts) {
        if (!enabled(p) || p.chart === chart) continue;
        const key = p.alias ?? p.name;
        const own = isDict(values[key]) ? values[key] : dict();
        const passed = mergeData(own, dict([["global", values.global]]), budget);
        if (p.chart) {
          if (!p.chart.library) deploy(p.chart, passed, release, key, level + 1);
          continue;
        }
        const kind = p.name.replace(/-(ha|cluster|replicaset)$/, "");
        const image = [`bitnami/${kind}`, kind].find(isTechnology);
        const name = key === release || release.includes(key) ? release : `${release}-${key}`;
        const file = `${chart.dir === "." ? "" : `${chart.dir}/`}Chart.yaml`;
        if (image) {
          needs.push(name);
          out.push({
            ...workload(name, image, file),
            aliases: [key, ...["master", "primary", "headless", "svc"].map((s) => `${name}-${s}`)]
          });
          continue;
        }
        const guess = fromValues(own, p.alias ?? as, file);
        if (guess) out.push(guess);
      }
      const found = render(chart, values, release, as);
      for (const w of found) {
        w.dependsOn = needs;
        w.chart = chart.dir;
        const short = w.name.startsWith(`${release}-`) ? w.name.slice(release.length + 1) : w.name;
        w.names = Array.from(/* @__PURE__ */ new Set([...found.length === 1 ? [as] : [], short]));
        out.push(w);
      }
      if (found.length === 0) {
        const file = `${chart.dir === "." ? "" : `${chart.dir}/`}values.yaml`;
        const passed = new Set(parts.map((p) => p.alias ?? p.name));
        const own = dict(Object.entries(values).filter(([k]) => !passed.has(k) && k !== "global"));
        const guess = fromValues(own, as, file);
        if (guess) out.push({ ...guess, dependsOn: needs, chart: chart.dir });
      }
    };
    const render = (chart, values, release, as) => {
      const defines = /* @__PURE__ */ new Map();
      const templates = (c) => (filesOf.get(c.dir) ?? []).filter(
        (f) => inside(c.dir === "." ? "templates" : `${c.dir}/templates`, f)
      );
      const main2 = [];
      const load = (c, level) => {
        if (level > MAX_LEVELS) return;
        for (const p of partsOf(c)) if (p.chart && p.chart !== c) load(p.chart, level + 1);
        for (const file of templates(c)) {
          try {
            const nodes = parseTemplate(read(file) ?? "", defines);
            budget.left -= 100;
            if (c === chart && !file.split("/").pop().startsWith("_")) main2.push({ file, nodes });
          } catch {
          }
        }
      };
      load(chart, 0);
      const renderer = new Renderer(defines, budget);
      const context = dict([
        ["Values", values],
        [
          "Chart",
          dict([
            ...Object.entries(chart.meta).map(
              ([k, v]) => [k[0].toUpperCase() + k.slice(1), v]
            ),
            ["Name", as]
          ])
        ],
        [
          "Release",
          dict([
            ["Name", release],
            ["Namespace", "default"],
            ["Service", "Helm"],
            ["Revision", 1],
            ["IsInstall", true],
            ["IsUpgrade", false]
          ])
        ],
        [
          "Capabilities",
          dict([
            [
              "KubeVersion",
              dict([
                ["Version", "v1.30.0"],
                ["GitVersion", "v1.30.0"],
                ["Major", "1"],
                ["Minor", "30"]
              ])
            ],
            ["APIVersions", dict([["Has", () => true]])]
          ])
        ],
        [
          "Files",
          dict([
            ["Get", () => ""],
            ["Glob", () => dict()],
            ["Lines", () => []]
          ])
        ]
      ]);
      const rendered = [];
      for (const { file, nodes } of main2) {
        context.Template = dict([
          ["Name", file],
          ["BasePath", dirOf(file)]
        ]);
        try {
          rendered.push({ file, text: renderer.render(nodes, context) });
        } catch (err) {
          if (err instanceof BudgetError) throw err;
        }
      }
      return manifestWorkloads(rendered);
    };
    for (const chart of charts.values()) {
      if (!chart.library && !brought.has(chart.dir))
        deploy(chart, void 0, chart.name, chart.name, 0);
    }
  } catch (err) {
    if (!(err instanceof BudgetError)) throw err;
    complete = false;
  }
  return { workloads: out, complete };
}
var workload = (name, image, file) => ({
  name,
  aliases: [],
  image,
  build: null,
  env: [],
  dependsOn: [],
  file,
  deployed: true
});
var ENV_KEYS = /^(env|envs|envVars|extraEnv|extraEnvs|extraEnvVars|environment|environmentVariables|config|configMap|configmap|configData|secrets?|settings|variables)$/;
function fromValues(values, name, file) {
  const { image } = values;
  const repository = isDict(image) ? [str2(image.registry), str2(image.repository) || str2(image.name)].filter(Boolean).join("/") : str2(image);
  const env = [];
  const look = (d, depth) => {
    for (const [key, v] of Object.entries(d)) {
      if (ENV_KEYS.test(key)) env.push(...envPairsOf(v));
      if (isDict(v) && depth < 3) look(v, depth + 1);
    }
  };
  look(values, 0);
  const settings = env.filter((e) => /^[A-Z][A-Z0-9_]+$/.test(e.name));
  if (!repository && settings.length === 0) return null;
  return { ...workload(name, repository || null, file), env: settings.slice(0, 500) };
}

// src/repo/unread.ts
var EVERYTHING = "*";
var MAX_UNREAD = 300;
function shortened(entries, most = MAX_UNREAD) {
  let all = new Set(entries);
  if (all.has(EVERYTHING)) return [EVERYTHING];
  const depthOf = (e) => e.replace(/\/$/, "").split("/").length;
  while (all.size > most) {
    const deepest = Math.max(...Array.from(all, depthOf));
    if (deepest <= 1) return [EVERYTHING];
    all = new Set(
      Array.from(
        all,
        (e) => depthOf(e) < deepest ? e : e.replace(/\/$/, "").split("/").slice(0, -1).join("/") + "/"
      )
    );
  }
  const folders = Array.from(all).filter((e) => e.endsWith("/"));
  return Array.from(all).filter((e) => !folders.some((f) => f !== e && e.startsWith(f))).sort();
}

// src/repo/hcl.ts
var HclError = class extends Error {
};
var MAX_DEPTH = 60;
var OPERATORS = [
  ["||"],
  ["&&"],
  ["==", "!="],
  ["<=", ">=", "<", ">"],
  ["+", "-"],
  ["*", "/", "%"]
];
var isIdent = (c) => c !== void 0 && /[\w-]/.test(c);
var literal = (value) => ({ is: "value", value });
function parseHcl(source) {
  return new Parser(source).file();
}
var Parser = class {
  constructor(s) {
    this.s = s;
  }
  i = 0;
  depth = 0;
  /** Inside brackets, where a new line doesn't end an expression. */
  open = 0;
  file() {
    const body = this.body(true);
    if (this.i < this.s.length) throw new HclError("Unexpected }");
    return body;
  }
  space(lines) {
    for (; ; ) {
      const c = this.s[this.i];
      if (c === " " || c === "	" || c === "\r" || lines && c === "\n") this.i++;
      else if (c === "#" || c === "/" && this.s[this.i + 1] === "/") {
        const end = this.s.indexOf("\n", this.i);
        this.i = end < 0 ? this.s.length : end;
      } else if (c === "/" && this.s[this.i + 1] === "*") {
        const end = this.s.indexOf("*/", this.i + 2);
        this.i = end < 0 ? this.s.length : end + 2;
      } else return;
    }
  }
  gap() {
    this.space(this.open > 0);
  }
  take(text2) {
    if (!this.s.startsWith(text2, this.i)) return false;
    this.i += text2.length;
    return true;
  }
  need(text2) {
    if (!this.take(text2)) throw new HclError(`Expected ${text2}`);
  }
  ident() {
    const from = this.i;
    while (isIdent(this.s[this.i])) this.i++;
    return this.s.slice(from, this.i);
  }
  deeper(read) {
    if (++this.depth > MAX_DEPTH) throw new HclError("Nested too deeply");
    const out = read();
    this.depth--;
    return out;
  }
  /** What's between brackets: new lines count as spaces there. */
  bracketed(read) {
    this.open++;
    const out = this.deeper(read);
    this.open--;
    return out;
  }
  body(top) {
    const body = { attributes: /* @__PURE__ */ new Map(), blocks: [] };
    const open = this.open;
    this.open = 0;
    for (; ; ) {
      this.space(true);
      if (this.i >= this.s.length) {
        if (!top) throw new HclError("A block is never closed");
        break;
      }
      if (this.s[this.i] === "}") break;
      if (this.take(",")) continue;
      const name = this.s[this.i] === '"' ? this.label() : this.ident();
      if (!name) throw new HclError(`Unexpected ${this.s[this.i]}`);
      this.space(false);
      if (this.s[this.i] === "=" && this.s[this.i + 1] !== "=") {
        this.i++;
        this.space(false);
        body.attributes.set(name, this.expr());
        continue;
      }
      const labels = [];
      while (this.s[this.i] !== "{") {
        const label = this.s[this.i] === '"' ? this.label() : this.ident();
        if (!label) throw new HclError("Expected a block");
        labels.push(label);
        this.space(false);
      }
      this.i++;
      body.blocks.push({ type: name, labels, body: this.deeper(() => this.body(false)) });
      this.need("}");
    }
    this.open = open;
    return body;
  }
  label() {
    const t = this.quoted();
    return t.is === "value" ? String(t.value) : "";
  }
  expr() {
    return this.deeper(() => {
      const test = this.binary(0);
      this.gap();
      if (!this.take("?")) return test;
      this.space(true);
      const then = this.expr();
      this.space(true);
      this.need(":");
      this.space(true);
      return { is: "if", test, then, otherwise: this.expr() };
    });
  }
  binary(level) {
    if (level === OPERATORS.length) return this.unary();
    let left = this.binary(level + 1);
    for (; ; ) {
      this.gap();
      const op = OPERATORS[level].find((o) => this.s.startsWith(o, this.i));
      if (!op || op === "/" && /[/*]/.test(this.s[this.i + 1] ?? "")) return left;
      this.i += op.length;
      this.space(true);
      left = { is: "op", op, left, right: this.binary(level + 1) };
    }
  }
  unary() {
    this.gap();
    if (this.s[this.i] === "!" && this.s[this.i + 1] !== "=") {
      this.i++;
      return this.deeper(() => ({ is: "not", of: this.unary() }));
    }
    if (this.take("-")) {
      return this.deeper(() => ({
        is: "op",
        op: "-",
        left: literal(0),
        right: this.unary()
      }));
    }
    let e = this.primary();
    for (; ; ) {
      if (this.s[this.i] === "." && this.s[this.i + 1] !== ".") {
        this.i++;
        if (this.take("*")) e = { is: "splat", from: e };
        else {
          const key = this.ident();
          if (!key) throw new HclError("Expected a name");
          e = { is: "get", from: e, key: literal(key) };
        }
      } else if (this.s[this.i] === "[") {
        this.i++;
        const from = e;
        e = this.bracketed(() => {
          this.gap();
          if (this.take("*")) return { is: "splat", from };
          return { is: "get", from, key: this.expr() };
        });
        this.space(true);
        this.need("]");
      } else return e;
    }
  }
  primary() {
    const c = this.s[this.i];
    if (c === '"') return this.quoted();
    if (c === "<" && this.s[this.i + 1] === "<") return this.heredoc();
    if (c === "(") {
      this.i++;
      const e = this.bracketed(() => {
        this.gap();
        return this.expr();
      });
      this.space(true);
      this.need(")");
      return e;
    }
    if (c === "[") {
      this.i++;
      return this.bracketed(() => this.items());
    }
    if (c === "{") {
      this.i++;
      return this.bracketed(() => this.entries());
    }
    if (/\d/.test(c ?? "")) {
      const m = /^\d+(\.\d+)?([eE][+-]?\d+)?/.exec(this.s.slice(this.i, this.i + 40));
      this.i += m[0].length;
      return literal(Number(m[0]));
    }
    const name = this.ident();
    if (!name) throw new HclError(`Unexpected ${c ?? "end"}`);
    if (name === "true" || name === "false") return literal(name === "true");
    if (name === "null") return literal(null);
    if (this.s[this.i] !== "(") return { is: "ref", root: name };
    this.i++;
    const args = this.bracketed(() => {
      const list2 = this.items(")");
      return list2.is === "list" ? list2.items : [];
    });
    return { is: "call", name, args };
  }
  /** `for a, b in` at the start of a bracket. */
  loop() {
    if (!/^for\s/.test(this.s.slice(this.i, this.i + 4))) return null;
    this.i += 4;
    const names = [];
    do {
      this.gap();
      names.push(this.ident());
      this.gap();
    } while (this.take(","));
    this.need("in");
    this.gap();
    const over = this.expr();
    this.gap();
    this.need(":");
    this.gap();
    return { names, over };
  }
  when() {
    this.gap();
    if (!/^if\b/.test(this.s.slice(this.i, this.i + 3))) return null;
    this.i += 2;
    this.gap();
    return this.expr();
  }
  items(close = "]") {
    const items = [];
    this.gap();
    const loop = close === "]" ? this.loop() : null;
    if (loop) {
      const value = this.expr();
      const when = this.when();
      this.gap();
      this.need("]");
      return { is: "for", ...loop, key: null, value, when };
    }
    while (!this.take(close)) {
      items.push(this.expr());
      this.gap();
      this.take("...");
      this.gap();
      if (!this.take(",") && this.s[this.i] !== close) throw new HclError(`Expected ${close}`);
      this.gap();
    }
    return { is: "list", items };
  }
  entries() {
    const entries = [];
    this.gap();
    const loop = this.loop();
    if (loop) {
      const key = this.expr();
      this.gap();
      this.need("=>");
      this.gap();
      const value = this.expr();
      this.gap();
      this.take("...");
      const when = this.when();
      this.gap();
      this.need("}");
      return { is: "for", ...loop, key, value, when };
    }
    while (!this.take("}")) {
      let key = this.unary();
      if (key.is === "ref") key = literal(key.root);
      this.gap();
      if (!this.take("=") && !this.take(":")) throw new HclError("Expected =");
      this.gap();
      this.open--;
      const open = this.open;
      this.open = 0;
      const value = this.expr();
      this.open = open + 1;
      this.gap();
      this.take(",");
      this.gap();
      entries.push([key, value]);
    }
    return { is: "object", entries };
  }
  quoted() {
    this.need('"');
    const e = this.template(() => this.s[this.i] === '"', true);
    this.need('"');
    return e;
  }
  heredoc() {
    const m = /^<<-?([A-Za-z_]\w{0,60})[ \t\r]*\n/.exec(this.s.slice(this.i, this.i + 100));
    if (!m) throw new HclError("Expected a heredoc");
    this.i += m[0].length;
    let end = this.i;
    for (; ; ) {
      const line = this.s.indexOf("\n", end);
      const text2 = this.s.slice(end, line < 0 ? void 0 : line);
      if (text2.trim() === m[1]) break;
      if (line < 0) throw new HclError("A heredoc never ends");
      end = line + 1;
    }
    const e = this.template(() => this.i >= end, false);
    this.i = end;
    this.space(false);
    this.need(m[1]);
    return e;
  }
  template(done, escapes) {
    const parts = [];
    let text2 = "";
    let from = this.i;
    const flush = () => {
      text2 += this.s.slice(from, this.i);
      if (text2) parts.push(literal(text2));
      text2 = "";
    };
    while (!done()) {
      const c = this.s[this.i];
      if (c === void 0 || escapes && c === "\n") throw new HclError("A string never ends");
      if (escapes && c === "\\") {
        text2 += this.s.slice(from, this.i);
        const next = this.s[this.i + 1];
        text2 += next === "n" ? "\n" : next === "t" ? "	" : next ?? "";
        this.i += 2;
        from = this.i;
      } else if ((c === "$" || c === "%") && this.s[this.i + 1] === "{") {
        if (this.s[this.i - 1] === c && this.i > from) {
          this.i += 2;
          continue;
        }
        flush();
        this.i += 2;
        this.take("~");
        if (c === "%") {
          while (this.s[this.i] !== "}" && this.s[this.i] !== void 0) this.i++;
        } else {
          parts.push(
            this.bracketed(() => {
              this.gap();
              return this.expr();
            })
          );
          this.space(true);
          this.take("~");
        }
        this.need("}");
        from = this.i;
      } else this.i++;
    }
    flush();
    if (parts.length === 0) return literal("");
    return parts.length === 1 && parts[0].is === "value" ? parts[0] : { is: "template", parts };
  }
};

// src/repo/terraform.ts
var isTerraformFile = (path) => /\.tf$/.test(path) && !/(^|\/)\.terraform\//.test(path);
var BUDGET2 = 1e6;
var MAX_INSTANCES = 50;
var MAX_MODULE_DEPTH = 6;
var MAX_MODULES = 1e3;
var MAX_THINGS = 5e3;
var MAX_TEXT2 = 4e3;
var MAX_LIST = 500;
var MAX_DEPTH2 = 300;
var OutOfBudget = class extends Error {
};
var UNKNOWN = /* @__PURE__ */ Symbol("unknown");
var Thing = class {
  constructor(type, label, body, scope, file) {
    this.type = type;
    this.label = label;
    this.body = body;
    this.scope = scope;
    this.file = file;
  }
  name = null;
};
var Ref = class {
  constructor(thing, attribute) {
    this.thing = thing;
    this.attribute = attribute;
  }
};
var Text = class {
  constructor(parts) {
    this.parts = parts;
  }
};
var Namespace = class {
  constructor(find) {
    this.find = find;
  }
};
var Instances = class {
  constructor(all) {
    this.all = all;
  }
};
var Lazy = class {
  constructor(expr, scope) {
    this.expr = expr;
    this.scope = scope;
  }
  value;
  state = "waiting";
};
var PLACE = /^(env|environment|environment_name|env_name|app_env|stage|stage_name|tier|workspace|region|aws_region|location|account|account_id|aws_account_id|project|project_id|project_name|gcp_project|namespace|prefix|suffix|name_prefix|name_suffix|resource_prefix|resource_suffix|unique_suffix|org|organization|company|hex|result|b64_url)$/;
var HOLE = "\uFFFC";
function lastName(e) {
  return e.is === "get" && e.key.is === "value" && typeof e.key.value === "string" ? e.key.value : null;
}
var isPlace = (e) => PLACE.test(lastName(e) ?? "");
var dirOf2 = (path) => path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : ".";
function resolvePath2(dir, to) {
  const parts = dir === "." ? [] : dir.split("/");
  for (const p of to.split("/")) {
    if (p === "..") parts.pop();
    else if (p && p !== ".") parts.push(p);
  }
  return parts.join("/") || ".";
}
var PRODUCTION2 = /^(prod|production|live)$/;
var REHEARSAL = /^(dev|development|stag|stage|staging|test|testing|qa|uat|sandbox|preview|preprod)$/;
var REGISTRY = [
  [/\/sqs\/aws/, "aws_sqs_queue"],
  [/\/sns\/aws/, "aws_sns_topic"],
  [/\/lambda\/aws/, "aws_lambda_function"],
  [/\/rds-aurora\/aws/, "aws_rds_cluster"],
  [/\/rds\/aws/, "aws_db_instance"],
  [/\/elasticache\/aws/, "aws_elasticache_cluster"],
  [/\/msk[\w-]*\/aws/, "aws_msk_cluster"],
  [/\/dynamodb-table\/aws/, "aws_dynamodb_table"],
  [/\/s3-bucket\/aws/, "aws_s3_bucket"],
  [/\/pubsub\/google/, "google_pubsub_topic"],
  [/\/memorystore\/google/, "google_redis_instance"],
  [/\/sql-db\/google\/\/modules\/mysql/, "google_sql_mysql"],
  [/\/sql-db\/google/, "google_sql_postgresql"]
];
function terraformWorkloads(files, read) {
  const found = { workloads: [], technologies: [], complete: true };
  const blocksIn = /* @__PURE__ */ new Map();
  for (const f of files) {
    const text2 = read(f);
    if (!text2) continue;
    try {
      const { blocks: blocks2 } = parseHcl(text2);
      const dir = dirOf2(f);
      const known = blocksIn.get(dir) ?? [];
      blocksIn.set(dir, known);
      for (const block of blocks2) known.push({ block, file: f });
    } catch (err) {
      if (!(err instanceof HclError)) throw err;
    }
  }
  if (blocksIn.size === 0) return found;
  const used = /* @__PURE__ */ new Set();
  for (const [dir, blocks2] of blocksIn) {
    for (const { block } of blocks2) {
      const source = block.type === "module" ? block.body.attributes.get("source") : void 0;
      if (source?.is === "value" && /^\.\.?\//.test(String(source.value)))
        used.add(resolvePath2(dir, String(source.value)));
    }
  }
  const roots = Array.from(blocksIn.keys()).filter((d) => !used.has(d));
  const nameOfDir = (d) => d.split("/").pop().toLowerCase();
  const applied = roots.filter(
    (d) => !REHEARSAL.test(nameOfDir(d)) || !roots.some((o) => dirOf2(o) === dirOf2(d) && PRODUCTION2.test(nameOfDir(o)))
  );
  const reader = new Reader(blocksIn);
  for (const dir of applied) {
    try {
      reader.load(dir, /* @__PURE__ */ new Map(), 0);
    } catch (err) {
      if (!(err instanceof OutOfBudget)) throw err;
      found.complete = false;
    }
  }
  try {
    describe(reader, found);
  } catch (err) {
    if (!(err instanceof OutOfBudget)) throw err;
    found.complete = false;
  }
  return found;
}
var Reader = class {
  constructor(blocksIn) {
    this.blocksIn = blocksIn;
  }
  things = [];
  left = BUDGET2;
  depth = 0;
  loaded = 0;
  /** The modules being read, one inside the other. */
  inside = [];
  add(thing) {
    if (this.things.push(thing) > MAX_THINGS) throw new OutOfBudget();
  }
  load(dir, given, depth) {
    if (++this.loaded > MAX_MODULES) throw new OutOfBudget();
    this.inside.push(dir);
    const module = this.read(dir, given, depth);
    this.inside.pop();
    return module;
  }
  read(dir, given, depth) {
    const module = {
      dir,
      depth,
      variables: new Map(given),
      locals: /* @__PURE__ */ new Map(),
      things: /* @__PURE__ */ new Map(),
      modules: /* @__PURE__ */ new Map(),
      outputs: /* @__PURE__ */ new Map()
    };
    const scope = { module, names: /* @__PURE__ */ new Map() };
    const blocks2 = this.blocksIn.get(dir) ?? [];
    for (const { block } of blocks2) {
      const { attributes } = block.body;
      const [label] = block.labels;
      if (block.type === "variable" && label && !module.variables.has(label)) {
        const value = attributes.get("default");
        if (value) module.variables.set(label, new Lazy(value, scope));
      } else if (block.type === "locals") {
        for (const [name, expr] of attributes) module.locals.set(name, new Lazy(expr, scope));
      } else if (block.type === "output" && label) {
        const value = attributes.get("value");
        if (value) module.outputs.set(label, value);
      }
    }
    const things = [];
    for (const { block, file } of blocks2) {
      const [type, label] = block.labels;
      if ((block.type === "resource" || block.type === "data") && type && label) {
        const key = `${block.type === "data" ? "data." : ""}${type}.${label}`;
        const declared = { all: /* @__PURE__ */ new Map(), single: true };
        module.things.set(key, declared);
        const add = (name, inner) => {
          const thing = new Thing(
            block.type === "data" && type !== "archive_file" ? `data.${type}` : type,
            label,
            block.body,
            inner,
            file
          );
          declared.all.set(name, thing);
          this.add(thing);
        };
        if (!block.body.attributes.has("for_each") && !block.body.attributes.has("count"))
          add("", scope);
        else
          things.push(() => {
            declared.single = this.instances(block.body, scope, add);
          });
      }
    }
    for (const { block, file } of blocks2) {
      const [label] = block.labels;
      if (block.type !== "module" || !label) continue;
      const declared = { all: /* @__PURE__ */ new Map(), single: true };
      module.modules.set(label, declared);
      things.push(() => {
        const from = block.body.attributes.get("source");
        const source = from?.is === "value" ? String(from.value) : "";
        const local = /^\.\.?\//.test(source) ? resolvePath2(dir, source) : null;
        declared.single = this.instances(block.body, scope, (name, inner) => {
          if (local !== null && this.inside.includes(local)) return;
          if (local !== null && this.blocksIn.has(local) && depth < MAX_MODULE_DEPTH) {
            const args = /* @__PURE__ */ new Map();
            for (const [k, v] of block.body.attributes) args.set(k, new Lazy(v, inner));
            declared.all.set(name, this.load(local, args, depth + 1));
            return;
          }
          const type = REGISTRY.find(([r]) => r.test(source))?.[1] ?? "module";
          const thing = new Thing(type, label, block.body, inner, file);
          declared.all.set(name, thing);
          this.add(thing);
        });
      });
    }
    for (const run of things) run();
    return module;
  }
  /** Runs `make` for each instance; true when it's a single one (no count or for_each). */
  instances(body, scope, make) {
    const { attributes } = body;
    const each = attributes.get("for_each");
    const count = attributes.get("count");
    const one = (name, names) => make(name, { module: scope.module, names: new Map([...scope.names, ...names]) });
    if (each) {
      const over = this.eval(each, scope);
      const items = isDict(over) ? Object.entries(over) : Array.isArray(over) ? over.map((v) => [textOf(v), v]) : null;
      if (!items)
        one("", [
          [
            "each",
            dict([
              ["key", UNKNOWN],
              ["value", UNKNOWN]
            ])
          ]
        ]);
      for (const [key, value] of (items ?? []).slice(0, MAX_INSTANCES))
        one(key, [
          [
            "each",
            dict([
              ["key", key || UNKNOWN],
              ["value", value]
            ])
          ]
        ]);
      return false;
    }
    if (count) {
      const n = this.eval(count, scope);
      const times = typeof n === "number" ? Math.min(n, MAX_INSTANCES) : 1;
      for (let i = 0; i < times; i++) one(String(i), [["count", dict([["index", i]])]]);
      return false;
    }
    one("", []);
    return true;
  }
  spend(cost = 1) {
    this.left -= cost;
    if (this.left < 0) throw new OutOfBudget();
  }
  eval(e, scope) {
    this.spend();
    return this.deeper(() => this.evaluate(e, scope), UNKNOWN);
  }
  /** `read`, unless it's too far down already. */
  deeper(read, otherwise) {
    if (this.depth >= MAX_DEPTH2) return otherwise;
    this.depth++;
    try {
      return read();
    } finally {
      this.depth--;
    }
  }
  evaluate(e, scope) {
    switch (e.is) {
      case "value":
        return e.value;
      case "template":
        return this.template(e.parts, scope);
      case "ref":
        return this.namespace(e.root, scope);
      case "get": {
        const from = this.eval(e.from, scope);
        const key = this.eval(e.key, scope);
        if (isDict(from) && e.key.is !== "value" && isPlace(e.key)) {
          const prod = Object.keys(from).find((k) => PRODUCTION2.test(k)) ?? Object.keys(from)[0];
          return prod === void 0 ? UNKNOWN : from[prod];
        }
        return this.get(from, key);
      }
      case "splat": {
        const from = this.eval(e.from, scope);
        if (from instanceof Instances) return Array.from(from.all.values());
        return Array.isArray(from) ? from : from === null || from === UNKNOWN ? from : [from];
      }
      case "call":
        return this.call(e.name, e.args, scope);
      case "list":
        return e.items.slice(0, MAX_LIST).map((x) => this.eval(x, scope));
      case "object": {
        const out = dict();
        for (const [k, v] of e.entries) {
          const key = this.eval(k, scope);
          if (typeof key === "string" || typeof key === "number") out[key] = this.eval(v, scope);
        }
        return out;
      }
      case "for": {
        const over = this.eval(e.over, scope);
        const items = Array.isArray(over) ? over.map((v, i) => [e.key ? i : i, v]) : isDict(over) ? Object.entries(over) : over instanceof Instances ? Array.from(over.all) : [];
        const list2 = [];
        const map2 = dict();
        for (const [key, value] of items.slice(0, MAX_LIST)) {
          const names = new Map(scope.names);
          if (e.names.length > 1) names.set(e.names[0], key);
          names.set(e.names[e.names.length - 1], value);
          const inner = { module: scope.module, names };
          if (e.when && this.eval(e.when, inner) === false) continue;
          const v = this.eval(e.value, inner);
          if (!e.key) list2.push(v);
          else {
            const k = this.eval(e.key, inner);
            if (typeof k === "string" || typeof k === "number") map2[k] = v;
          }
        }
        return e.key ? map2 : list2;
      }
      case "if": {
        const test = this.eval(e.test, scope);
        return this.eval(test === false ? e.otherwise : e.then, scope);
      }
      case "not": {
        const v = this.eval(e.of, scope);
        return typeof v === "boolean" ? !v : UNKNOWN;
      }
      case "op": {
        if (isPlace(e.left) || isPlace(e.right)) return UNKNOWN;
        const [a, b] = [this.eval(e.left, scope), this.eval(e.right, scope)];
        if (e.op === "&&")
          return a === false || b === false ? false : a === true && b === true ? true : UNKNOWN;
        if (e.op === "||")
          return a === true || b === true ? true : a === false && b === false ? false : UNKNOWN;
        const plain = (v) => v === null || ["string", "number", "boolean"].includes(typeof v);
        if (!plain(a) || !plain(b)) return UNKNOWN;
        if (e.op === "==") return a === b;
        if (e.op === "!=") return a !== b;
        if (typeof a !== "number" || typeof b !== "number") return UNKNOWN;
        switch (e.op) {
          case "<":
            return a < b;
          case ">":
            return a > b;
          case "<=":
            return a <= b;
          case ">=":
            return a >= b;
          case "+":
            return a + b;
          case "-":
            return a - b;
          case "*":
            return a * b;
          case "/":
            return b ? a / b : UNKNOWN;
          default:
            return b ? a % b : UNKNOWN;
        }
      }
    }
  }
  template(exprs, scope) {
    const parts = [];
    for (const e of exprs) {
      if (e.is !== "value" && isPlace(e)) {
        parts.push(HOLE);
        continue;
      }
      const v = this.eval(e, scope);
      if (v instanceof Ref) parts.push(v.thing.type.startsWith("random_") ? HOLE : v);
      else if (v instanceof Text) parts.push(...v.parts);
      else if (typeof v === "string") parts.push(v || HOLE);
      else if (typeof v === "number" || typeof v === "boolean") parts.push(String(v));
      else parts.push(HOLE);
    }
    return this.assembled(parts);
  }
  force(lazy) {
    if (!lazy || lazy.state === "busy") return UNKNOWN;
    if (lazy.state === "waiting") {
      lazy.state = "busy";
      lazy.value = this.eval(lazy.expr, lazy.scope);
      lazy.state = "done";
    }
    return lazy.value;
  }
  namespace(root, scope) {
    if (scope.names.has(root)) return scope.names.get(root);
    const { module } = scope;
    switch (root) {
      case "var":
        return new Namespace((n) => this.force(module.variables.get(n)));
      case "local":
        return new Namespace((n) => this.force(module.locals.get(n)));
      case "path":
        return new Namespace((n) => n === "module" ? module.dir : UNKNOWN);
      case "data":
        return new Namespace(
          (type) => new Namespace((n) => valueOf(module.things.get(`data.${type}.${n}`)))
        );
      case "module":
        return new Namespace((n) => valueOf(module.modules.get(n)));
      default:
        return new Namespace((n) => valueOf(module.things.get(`${root}.${n}`)));
    }
  }
  get(from, key) {
    if (from instanceof Ref) {
      const more = typeof key === "string" && from.attribute === null ? key : from.attribute;
      return new Ref(from.thing, more);
    }
    if (typeof key !== "string" && typeof key !== "number") return UNKNOWN;
    const name = String(key);
    if (from instanceof Namespace) return from.find(name);
    if (from instanceof Instances) return from.all.get(name) ?? UNKNOWN;
    if (from instanceof ModuleValue) {
      const output = from.module.outputs.get(name);
      return output ? this.eval(output, { module: from.module, names: /* @__PURE__ */ new Map() }) : UNKNOWN;
    }
    if (Array.isArray(from)) return from[Number(key)] ?? UNKNOWN;
    if (isDict(from)) return Object.hasOwn(from, name) ? from[name] : UNKNOWN;
    return UNKNOWN;
  }
  call(name, args, scope) {
    if (name === "contains" && args.some(isPlace)) return UNKNOWN;
    const v = args.slice(0, MAX_LIST).map((a) => this.eval(a, scope));
    this.spend(v.reduce((n, x) => n + (Array.isArray(x) ? x.length / 4 : 1), 0));
    const lists = () => v.flatMap((x) => Array.isArray(x) ? x : []).slice(0, MAX_LIST);
    const text2 = (f) => typeof v[0] === "string" ? f(v[0]) : v[0] ?? UNKNOWN;
    switch (name) {
      // What a value is written as doesn't matter here: it's read as itself
      case "jsonencode":
      case "jsondecode":
      case "yamlencode":
      case "toset":
      case "tolist":
      case "tomap":
      case "tostring":
      case "tonumber":
      case "sensitive":
      case "nonsensitive":
      case "one":
        return name === "one" && Array.isArray(v[0]) ? v[0][0] : v[0] ?? UNKNOWN;
      case "merge":
        return dict(v.flatMap((x) => isDict(x) ? Object.entries(x) : []).slice(0, MAX_LIST));
      case "concat":
        return lists();
      case "flatten":
        return lists().flatMap((x) => Array.isArray(x) ? x : [x]).slice(0, MAX_LIST);
      case "distinct":
      case "compact":
      case "sort":
        return Array.from(new Set(lists())).filter((x) => x !== "" && x !== null);
      case "keys":
        return isDict(v[0]) ? Object.keys(v[0]) : UNKNOWN;
      case "values":
        return v[0] instanceof Instances ? Array.from(v[0].all.values()) : isDict(v[0]) ? Object.values(v[0]) : UNKNOWN;
      case "lookup": {
        const at2 = this.get(v[0], v[1]);
        return at2 === UNKNOWN ? v[2] ?? UNKNOWN : at2;
      }
      case "element":
        return Array.isArray(v[0]) && v[0].length > 0 && typeof v[1] === "number" ? v[0][v[1] % v[0].length] : UNKNOWN;
      case "length":
        return Array.isArray(v[0]) ? v[0].length : isDict(v[0]) ? Object.keys(v[0]).length : UNKNOWN;
      case "try":
        return v.find((x) => x !== UNKNOWN) ?? UNKNOWN;
      case "coalesce":
        return v.find((x) => x !== UNKNOWN && x !== null && x !== "") ?? UNKNOWN;
      case "contains":
        return Array.isArray(v[0]) && v[1] !== UNKNOWN ? v[0].includes(v[1]) : UNKNOWN;
      case "lower":
        return text2((s) => s.toLowerCase());
      case "upper":
        return text2((s) => s.toUpperCase());
      case "trimspace":
        return text2((s) => s.trim());
      case "replace":
        return text2(
          (s) => typeof v[1] === "string" && typeof v[2] === "string" && v[1] && !v[1].startsWith("/") ? this.replaced(s.slice(0, MAX_TEXT2), v[1], v[2]) : s
        );
      case "substr":
      case "trimsuffix":
      case "trimprefix":
        return v[0] ?? UNKNOWN;
      case "split":
        return typeof v[0] === "string" && typeof v[1] === "string" && v[0] ? v[1].split(v[0]).slice(0, MAX_LIST) : UNKNOWN;
      case "join": {
        if (!Array.isArray(v[1]) || typeof v[0] !== "string") return UNKNOWN;
        const sep = v[0];
        const list2 = args[1].is === "list" ? args[1].items : null;
        return this.joined(
          v[1].flatMap((x, i) => {
            const part = list2 && isPlace(list2[i]) ? UNKNOWN : x;
            return i ? [sep, part] : [part];
          })
        );
      }
      case "format": {
        if (typeof v[0] !== "string") return UNKNOWN;
        let n = 0;
        const parts = [];
        for (const piece of v[0].split(/(%[sdvq])/).slice(0, MAX_LIST)) {
          if (!/^%[sdvq]$/.test(piece)) parts.push(piece);
          else {
            n++;
            parts.push(args[n] && !isPlace(args[n]) ? v[n] : UNKNOWN);
          }
        }
        return this.joined(parts);
      }
      default:
        return UNKNOWN;
    }
  }
  replaced(text2, from, to) {
    const parts = text2.split(from);
    this.spend(parts.length * to.length / 64);
    return parts.join(to).slice(0, MAX_TEXT2);
  }
  /** Parts put together as text, unless they refer to a resource. */
  assembled(parts) {
    let size = 0;
    for (const p of parts) size += typeof p === "string" ? p.length : 1;
    this.spend(parts.length + size / 64);
    if (parts.length > MAX_LIST) return UNKNOWN;
    if (parts.some((p) => p instanceof Ref)) return size > MAX_TEXT2 ? UNKNOWN : new Text(parts);
    return filled2(parts.join("").slice(0, MAX_TEXT2)) || UNKNOWN;
  }
  joined(values) {
    const parts = values.flatMap((v) => {
      if (v instanceof Ref) return [v];
      if (v instanceof Text) return v.parts;
      return typeof v === "string" || typeof v === "number" ? [String(v)] : [HOLE];
    });
    return this.assembled(parts);
  }
  // ── Looking inside a resource
  attribute(thing, name) {
    const e = thing.body.attributes.get(name);
    return e ? this.eval(e, thing.scope) : UNKNOWN;
  }
  /** Its blocks of a type, those a `dynamic` block makes included. */
  blocks(at2, type) {
    const out = [];
    for (const b of at2.body.blocks) {
      if (b.type === type) out.push({ body: b.body, scope: at2.scope });
      if (b.type !== "dynamic" || b.labels[0] !== type) continue;
      const content = b.body.blocks.find((c) => c.type === "content");
      const over = b.body.attributes.get("for_each");
      if (!content || !over) continue;
      const items = this.eval(over, at2.scope);
      const iterator = b.body.attributes.get("iterator");
      const name = iterator?.is === "ref" ? iterator.root : type;
      const entries = isDict(items) ? Object.entries(items) : Array.isArray(items) ? items.map((v) => [v, v]) : [];
      for (const [key, value] of entries.slice(0, MAX_LIST)) {
        this.spend();
        const names = new Map(at2.scope.names);
        names.set(
          name,
          dict([
            ["key", key],
            ["value", value]
          ])
        );
        out.push({ body: content.body, scope: { module: at2.scope.module, names } });
      }
    }
    return out;
  }
  within(at2, ...path) {
    let here = [at2];
    for (const type of path) here = here.flatMap((x) => this.blocks(x, type)).slice(0, MAX_LIST);
    return here;
  }
  value(at2, name) {
    const e = at2.body.attributes.get(name);
    return e ? this.eval(e, at2.scope) : UNKNOWN;
  }
};
var ModuleValue = class {
  constructor(module) {
    this.module = module;
  }
};
function valueOf(d) {
  if (!d) return UNKNOWN;
  const wrap = (x) => x instanceof Thing ? new Ref(x, null) : new ModuleValue(x);
  if (d.single) {
    const [only] = d.all.values();
    return only ? wrap(only) : UNKNOWN;
  }
  return new Instances(new Map(Array.from(d.all, ([k, x]) => [k, wrap(x)])));
}
function filled2(text2) {
  if (!text2.includes(HOLE)) return text2;
  if (text2.includes("://")) return text2.split(HOLE).join("localhost");
  return text2.split(HOLE).map((p, i, all) => {
    const from = i > 0 ? p.replace(/^[-_.]+/, "") : p;
    return i < all.length - 1 ? from.replace(/[-_.]+$/, "") : from;
  }).filter(Boolean).join("-");
}
var textOf = (v) => typeof v === "string" ? v : typeof v === "number" || typeof v === "boolean" ? String(v) : "";
var CHANNELS = {
  aws_sqs_queue: ["sqs", "name"],
  aws_sns_topic: ["sns", "name"],
  aws_kinesis_stream: ["kinesis", "name"],
  google_pubsub_topic: ["pubsub", "name"],
  azurerm_servicebus_queue: ["servicebus", "name"],
  azurerm_servicebus_topic: ["servicebus", "name"],
  kafka_topic: ["kafka", "name"],
  confluent_kafka_topic: ["kafka", "topic_name"],
  aiven_kafka_topic: ["kafka", "topic_name"],
  rabbitmq_queue: ["rabbitmq", "name"],
  rabbitmq_exchange: ["rabbitmq", "name"]
};
var TECHNOLOGIES = {
  aws_dynamodb_table: "dynamodb",
  aws_s3_bucket: "s3",
  aws_msk_cluster: "kafka",
  aws_msk_serverless_cluster: "kafka",
  aws_docdb_cluster: "mongodb",
  mongodbatlas_cluster: "mongodb",
  mongodbatlas_advanced_cluster: "mongodb",
  aws_opensearch_domain: "elasticsearch",
  aws_elasticsearch_domain: "elasticsearch",
  aws_keyspaces_table: "cassandra",
  google_redis_instance: "redis",
  azurerm_redis_cache: "redis",
  azurerm_servicebus_namespace: "servicebus",
  google_sql_mysql: "mysql",
  google_sql_postgresql: "postgres",
  azurerm_postgresql_flexible_server: "postgres",
  azurerm_postgresql_server: "postgres",
  azurerm_mysql_flexible_server: "mysql"
};
var DATABASES = {
  google_sql_database: "instance",
  azurerm_postgresql_flexible_server_database: "server_id",
  azurerm_postgresql_database: "server_name",
  azurerm_mysql_flexible_database: "server_name"
};
var WORKLOADS = /* @__PURE__ */ new Set([
  "module",
  "aws_lambda_function",
  "aws_ecs_task_definition",
  "aws_apprunner_service",
  "google_cloud_run_service",
  "google_cloud_run_v2_service",
  "google_cloud_run_v2_job",
  "google_cloudfunctions_function",
  "google_cloudfunctions2_function",
  "azurerm_linux_function_app",
  "azurerm_windows_function_app",
  "azurerm_linux_web_app",
  "azurerm_windows_web_app",
  "azurerm_container_app",
  "kubernetes_deployment",
  "kubernetes_deployment_v1",
  "kubernetes_stateful_set",
  "kubernetes_stateful_set_v1",
  "kubernetes_cron_job",
  "kubernetes_cron_job_v1"
]);
var SIDECAR = /(fluent|datadog|envoy|xray|otel|collector|log[-_]?router|newrelic|proxy|agent)/i;
var ENV_ARGUMENTS = /^(env|envs|env_vars|environment|environments?_variables|environment_vars|app_settings|variables|container_env(ironment)?|secrets?)$/;
function describe(r, found) {
  const technologies = /* @__PURE__ */ new Set();
  const nameOf = (thing) => {
    if (thing.name !== null) return thing.name;
    thing.name = thing.label.replace(/_/g, "-");
    const at2 = { body: thing.body, scope: thing.scope };
    const [metadata] = r.blocks(at2, "metadata");
    const given = r.deeper(
      () => [
        ...CHANNELS[thing.type.replace(/^data\./, "")]?.slice(1) ?? [],
        "function_name",
        "family",
        "topic",
        "service_name",
        "name"
      ].map((a) => r.value(at2, a)).concat(metadata ? [r.value(metadata, "name")] : []).map((v) => written(v)).find((s) => s && !s.includes("://") && s !== "this" && s !== "main"),
      void 0
    );
    if (given) thing.name = given;
    return thing.name;
  };
  const hostOf = (thing) => nameOf(thing).toLowerCase().replace(/[^a-z0-9.-]+/g, "-");
  function written(v, as = nameIn2) {
    if (v instanceof Ref) return as(v);
    if (v instanceof Text)
      return filled2(v.parts.map((p) => typeof p === "string" ? p : as(p) || HOLE).join("")).slice(
        0,
        MAX_TEXT2
      );
    return textOf(v);
  }
  function nameIn2(ref) {
    return ref.attribute === null || /^(name|id|function_name|family|bucket|topic_name|repository_url|image_uri)$/.test(
      ref.attribute
    ) ? nameOf(ref.thing) : "";
  }
  const refsIn = (v) => v instanceof Ref ? [v.thing] : v instanceof Text ? v.parts.flatMap((p) => p instanceof Ref ? [p.thing] : []) : [];
  const databasesOn = /* @__PURE__ */ new Map();
  for (const t of r.things) {
    const server = DATABASES[t.type];
    if (!server) continue;
    for (const on of refsIn(r.attribute(t, server)))
      databasesOn.set(on, [...databasesOn.get(on) ?? [], nameOf(t)]);
  }
  const stores = /* @__PURE__ */ new Map();
  const storeOf = (thing) => {
    const known = stores.get(thing);
    if (known !== void 0) return known;
    stores.set(thing, null);
    const store = r.deeper(() => readStore(thing), null);
    stores.set(thing, store);
    if (store) technologies.add(store.technology);
    return store;
  };
  const readStore = (thing) => {
    const type = thing.type.replace(/^data\./, "");
    const channel = CHANNELS[type];
    if (channel) return { technology: channel[0], name: nameOf(thing) };
    if (Object.hasOwn(DATABASES, type)) {
      const [server] = refsIn(r.attribute(thing, DATABASES[type]));
      const on = server && storeOf(server);
      return on ? { technology: on.technology, name: nameOf(thing) } : null;
    }
    const engine = (...names) => names.map((n) => written(r.attribute(thing, n)).toLowerCase()).find(Boolean) ?? "";
    const sql = (e) => /postgres/.test(e) ? "postgres" : /mysql|mariadb/.test(e) ? "mysql" : null;
    const only = databasesOn.get(thing);
    switch (type) {
      case "aws_db_instance":
      case "aws_rds_cluster": {
        const technology = sql(engine("engine"));
        const name = written(
          r.attribute(thing, type === "aws_db_instance" ? "db_name" : "database_name")
        );
        return technology ? { technology, ...name ? { name } : {} } : null;
      }
      case "google_sql_database_instance": {
        const technology = sql(engine("database_version"));
        return technology ? { technology, ...only?.length === 1 ? { name: only[0] } : {} } : null;
      }
      case "aws_elasticache_cluster":
      case "aws_elasticache_replication_group":
      case "aws_elasticache_serverless_cache":
        return { technology: engine("engine") === "memcached" ? "memcached" : "redis" };
      case "aws_mq_broker":
        return engine("engine_type") === "rabbitmq" ? { technology: "rabbitmq" } : null;
      case "google_pubsub_subscription": {
        const [topic] = refsIn(r.attribute(thing, "topic"));
        return topic ? storeOf(topic) : null;
      }
      default:
        return Object.hasOwn(TECHNOLOGIES, type) ? {
          technology: TECHNOLOGIES[type],
          ...only?.length === 1 ? { name: only[0] } : {}
        } : null;
    }
  };
  const runs = /* @__PURE__ */ new Map();
  const make = (thing, image, settings, also) => {
    const name = nameOf(thing);
    const label = thing.label.replace(/_/g, "-");
    const workload2 = {
      name: hostOf(thing),
      aliases: [],
      image: written(image) || null,
      build: null,
      env: [],
      dependsOn: [],
      file: thing.file,
      deployed: true,
      names: Array.from(
        new Set(
          [name, label, ...also].filter((n) => n && !/^(this|main|default|app|service|function|lambda)$/.test(n)).flatMap((n) => [
            n,
            n.replace(/_/g, "-"),
            n.replace(/[-_](lambda|function|fn|service|svc|task|app)$/, "")
          ])
        )
      ),
      uses: []
    };
    for (const [setting, v] of settings.slice(0, MAX_LIST)) {
      let isStore = false;
      for (const t of refsIn(v)) {
        const store = storeOf(t);
        if (!store) continue;
        isStore = true;
        workload2.uses.push({ ...store, setting });
      }
      const value = written(
        v,
        (ref) => WORKLOADS.has(ref.thing.type) ? v instanceof Ref ? `http://${hostOf(ref.thing)}` : hostOf(ref.thing) : "localhost"
      );
      if (!(isStore && v instanceof Ref)) workload2.env.push({ name: setting, value });
    }
    const at2 = { body: thing.body, scope: thing.scope };
    for (const a of ["source_path", "source_dir", "filename"]) {
      let from = r.value(at2, a);
      const [archive] = refsIn(from);
      if (archive?.type === "archive_file")
        from = [r.attribute(archive, "source_dir"), r.attribute(archive, "source_file")].find(
          (v) => v !== UNKNOWN
        );
      const path = written(from);
      if (path.includes("/")) {
        const inRepo = path.startsWith(`${thing.scope.module.dir}/`) ? resolvePath2(".", path) : resolvePath2(thing.scope.module.dir, path);
        workload2.source ??= inRepo;
      }
    }
    runs.set(thing, workload2);
  };
  const pairs = (v) => {
    if (isDict(v)) return Object.entries(v);
    if (!Array.isArray(v)) return [];
    return v.filter(isDict).flatMap((e) => {
      const name = textOf(e.name);
      return name ? [[name, e.value ?? e.valueFrom ?? ""]] : [];
    });
  };
  const parsed = (v) => {
    if (typeof v !== "string" && !(v instanceof Text)) return v;
    const refs = [];
    const text2 = typeof v === "string" ? v : v.parts.map((p) => typeof p === "string" ? p : `${HOLE}${refs.push(p) - 1}${HOLE}`).join("");
    const revive = (_k, x) => {
      if (typeof x !== "string") return isDict(x) ? dict(Object.entries(x)) : x;
      if (!x.includes(HOLE)) return x;
      const parts = x.split(HOLE).map((p, i) => i % 2 ? refs[Number(p)] ?? "" : p).filter((p) => p !== "");
      return parts.length === 1 && parts[0] instanceof Ref ? parts[0] : new Text(parts);
    };
    try {
      return JSON.parse(text2, revive);
    } catch {
      return UNKNOWN;
    }
  };
  for (const thing of r.things) {
    storeOf(thing);
    if (!WORKLOADS.has(thing.type)) continue;
    const at2 = { body: thing.body, scope: thing.scope };
    const { type } = thing;
    if (type === "module") {
      const settings = [];
      let image = UNKNOWN;
      for (const [name, e] of thing.body.attributes) {
        if (ENV_ARGUMENTS.test(name)) settings.push(...pairs(r.eval(e, thing.scope)));
        else if (/^(container_)?image(_uri|_url|_name)?$/.test(name))
          image = r.eval(e, thing.scope);
      }
      if (settings.length > 0 || written(image)) make(thing, image, settings, []);
    } else if (type === "aws_ecs_task_definition") {
      const containers = parsed(r.value(at2, "container_definitions"));
      const all = (Array.isArray(containers) ? containers : isDict(containers) ? Object.values(containers) : []).filter(isDict);
      const main2 = all.filter((c) => !SIDECAR.test(textOf(c.name)));
      const settings = (main2.length ? main2 : all).flatMap((c) => [
        ...pairs(c.environment),
        ...pairs(c.secrets)
      ]);
      make(thing, main2[0]?.image, settings, main2.length === 1 ? [written(main2[0].name)] : []);
    } else if (type.startsWith("azurerm_") && type !== "azurerm_container_app") {
      make(thing, UNKNOWN, pairs(r.value(at2, "app_settings")), []);
    } else if (type === "aws_lambda_function" || type.startsWith("google_cloudfunctions")) {
      const settings = [
        ...pairs(r.value(at2, "environment_variables")),
        ...[at2, ...r.within(at2, "service_config")].flatMap((b) => [
          ...b === at2 ? [] : pairs(r.value(b, "environment_variables")),
          ...r.blocks(b, "environment").flatMap((e) => pairs(r.value(e, "variables")))
        ])
      ];
      make(thing, r.value(at2, "image_uri"), settings, []);
    } else {
      const paths = [
        ["template", "containers"],
        ["template", "template", "containers"],
        ["template", "spec", "containers"],
        ["template", "container"],
        ["spec", "template", "spec", "container"],
        ["spec", "job_template", "spec", "template", "spec", "container"],
        ["source_configuration", "image_repository"]
      ];
      const containers = paths.flatMap((p) => r.within(at2, ...p));
      const settings = containers.flatMap((c) => [
        ...r.blocks(c, "env").map((e) => [textOf(r.value(e, "name")), r.value(e, "value")]),
        ...r.blocks(c, "image_configuration").flatMap((e) => pairs(r.value(e, "runtime_environment_variables")))
      ]);
      const image = containers.flatMap((c) => [r.value(c, "image"), r.value(c, "image_identifier")]).find((v) => v !== UNKNOWN);
      make(
        thing,
        image,
        settings.filter(([n]) => n),
        []
      );
    }
  }
  const consumes = (thing, from, setting, name) => {
    const store = storeOf(from);
    const workload2 = thing && runs.get(thing);
    if (!store || !workload2) return;
    workload2.uses.push({ ...store, ...name ? { name } : {}, how: "consumes", setting });
  };
  const readers = /* @__PURE__ */ new Map();
  for (const t of r.things) {
    const setting = `${t.type}.${t.label}`;
    if (t.type === "aws_lambda_event_source_mapping") {
      const [by] = refsIn(r.attribute(t, "function_name"));
      const topics = r.attribute(t, "topics");
      for (const from of refsIn(r.attribute(t, "event_source_arn"))) {
        if (by) readers.set(from, [...readers.get(from) ?? [], by]);
        const names = Array.isArray(topics) ? topics.map(textOf).filter(Boolean) : [];
        if (names.length > 0) for (const n of names.slice(0, 20)) consumes(by, from, setting, n);
        else if (storeOf(from)?.technology !== "dynamodb") consumes(by, from, setting);
      }
    } else if (t.type === "google_pubsub_subscription") {
      for (const push of r.blocks({ body: t.body, scope: t.scope }, "push_config"))
        for (const by of refsIn(r.value(push, "push_endpoint")))
          for (const topic of refsIn(r.attribute(t, "topic"))) consumes(by, topic, setting);
    } else if (t.type.startsWith("google_cloudfunctions")) {
      const at2 = { body: t.body, scope: t.scope };
      for (const event of r.blocks(at2, "event_trigger"))
        for (const topic of [
          ...refsIn(r.value(event, "pubsub_topic")),
          ...refsIn(r.value(event, "resource"))
        ])
          consumes(t, topic, setting);
    }
  }
  for (const t of r.things) {
    if (t.type !== "aws_sns_topic_subscription") continue;
    const setting = `${t.type}.${t.label}`;
    for (const topic of refsIn(r.attribute(t, "topic_arn"))) {
      for (const to of refsIn(r.attribute(t, "endpoint"))) {
        if (runs.has(to)) consumes(to, topic, setting);
        else for (const by of readers.get(to) ?? []) consumes(by, topic, setting);
      }
    }
  }
  found.workloads.push(...runs.values());
  found.technologies.push(...technologies);
}

// src/repo/describe.ts
var import_yaml5 = __toESM(require_dist(), 1);
var MAX_OPERATIONS = 40;
var MAX_SCHEMA_CHARS = 512 * 1024;
var OPENAPI = /^(openapi|swagger)([.-][\w.-]*)?\.(ya?ml|json)$|\.(openapi|swagger)\.(ya?ml|json)$/i;
var GRAPHQL = /(^|\/)[^/]*schema[^/]*\.(graphqls?|gql)$|\.graphqls$/i;
var SQL_DIR = /(^|\/)(migrations?|migrate|schema|sql|db|database|flyway|liquibase)\//i;
function isSchemaFile(path) {
  const base = path.split("/").pop() ?? "";
  return OPENAPI.test(base) || /\.proto$/i.test(base) || GRAPHQL.test(path) || /\.sql$/i.test(base) && (SQL_DIR.test(path) || /^(schema|structure)\.sql$/i.test(base)) || /\.prisma$/i.test(base) || /(^|\/)db\/schema\.rb$/.test(path);
}
var METHODS = ["get", "post", "put", "patch", "delete", "head", "options"];
function apisIn(path, text2) {
  if (text2.length > MAX_SCHEMA_CHARS) return [];
  const base = path.split("/").pop() ?? "";
  if (OPENAPI.test(base)) return openApi(path, text2);
  if (/\.proto$/i.test(base)) return protoServices(path, text2);
  if (GRAPHQL.test(path)) return graphqlSchema(path, text2);
  return [];
}
function openApi(path, text2) {
  let doc;
  try {
    doc = (0, import_yaml5.parse)(text2, { maxAliasCount: 100, logLevel: "error" });
  } catch {
    return [];
  }
  if (!doc || typeof doc !== "object") return [];
  const spec = doc;
  if (!spec.openapi && !spec.swagger) return [];
  const operations = [];
  if (spec.paths && typeof spec.paths === "object") {
    for (const [route, item] of Object.entries(spec.paths)) {
      if (!item || typeof item !== "object") continue;
      for (const method of METHODS) {
        if (method in item) operations.push(`${method.toUpperCase()} ${route}`);
      }
    }
  }
  const title = typeof spec.info?.title === "string" ? spec.info.title.trim() : "";
  return [
    {
      kind: "http",
      name: title && title.length <= 40 ? title : "HTTP API",
      operations: operations.slice(0, MAX_OPERATIONS),
      count: operations.length,
      source: path
    }
  ];
}
var withoutComments2 = (text2) => text2.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/[^\n]*/g, "$1");
function blocks(text2, opener) {
  const out = [];
  for (const m of text2.matchAll(opener)) {
    let depth = 0;
    const start = (m.index ?? 0) + m[0].length;
    let end = start;
    for (let i = start - 1; i < text2.length; i++) {
      if (text2[i] === "{") depth++;
      else if (text2[i] === "}" && --depth === 0) {
        end = i;
        break;
      }
    }
    out.push({ name: m[1], body: text2.slice(start, end) });
  }
  return out;
}
function protoServices(path, text2) {
  return blocks(withoutComments2(text2), /\bservice\s+(\w+)\s*\{/g).map(({ name, body }) => {
    const rpcs = Array.from(body.matchAll(/\brpc\s+(\w+)\s*\(/g), (r) => r[1]);
    return {
      kind: "grpc",
      name,
      operations: rpcs.slice(0, MAX_OPERATIONS),
      count: rpcs.length,
      source: path
    };
  });
}
function graphqlSchema(path, text2) {
  const clean = text2.replace(/#[^\n]*/g, "").replace(/"""[\s\S]*?"""/g, "");
  const operations = [];
  for (const [root, word] of [
    ["Query", "query"],
    ["Mutation", "mutation"],
    ["Subscription", "subscription"]
  ]) {
    const opener = new RegExp(`\\b(?:extend\\s+)?type\\s+(${root})\\b[^{]*\\{`, "g");
    for (const { body } of blocks(clean, opener)) {
      for (const f of body.matchAll(/^\s*(\w+)\s*[(:]/gm)) operations.push(`${word} ${f[1]}`);
    }
  }
  if (operations.length === 0) return [];
  return [
    {
      kind: "graphql",
      name: "GraphQL API",
      operations: operations.slice(0, MAX_OPERATIONS),
      count: operations.length,
      source: path
    }
  ];
}
var unquote = (name) => {
  const bare = name.replace(/[`"[\]]/g, "");
  return bare.split(".").pop().toLowerCase();
};
function tablesIn(files) {
  const tables = /* @__PURE__ */ new Set();
  const PART = '[`"\\[]?\\w+[`"\\]]?';
  const NAME = `((?:${PART}\\.)*${PART})`;
  const sorted = [...files].sort((a, b) => a.path.localeCompare(b.path, "en", { numeric: true }));
  for (const { path, text: text2 } of sorted) {
    if (text2.length > MAX_SCHEMA_CHARS) continue;
    if (/\.sql$/i.test(path)) {
      const sql = text2.replace(/--[^\n]*/g, "").replace(/\/\*[\s\S]*?\*\//g, "");
      const statement = new RegExp(
        `\\b(?:create\\s+(?:temporary\\s+|temp\\s+|unlogged\\s+)?table\\s+(?:if\\s+not\\s+exists\\s+)?${NAME}|drop\\s+table\\s+(?:if\\s+exists\\s+)?${NAME}|alter\\s+table\\s+(?:if\\s+exists\\s+)?${NAME}\\s+rename\\s+to\\s+${NAME})`,
        "gi"
      );
      for (const m of sql.matchAll(statement)) {
        const isTemp = /^create\s+(temporary|temp)\b/i.test(m[0]);
        if (m[1] && !isTemp) tables.add(unquote(m[1]));
        else if (m[2]) tables.delete(unquote(m[2]));
        else if (m[3] && m[4]) {
          tables.delete(unquote(m[3]));
          tables.add(unquote(m[4]));
        }
      }
    } else if (/\.prisma$/i.test(path)) {
      for (const { name, body } of blocks(text2, /^model\s+(\w+)\s*\{/gm)) {
        const mapped = /@@map\(\s*"([^"]+)"\s*\)/.exec(body)?.[1];
        tables.add((mapped ?? name).toLowerCase());
      }
    } else if (/schema\.rb$/.test(path)) {
      for (const m of text2.matchAll(/\bcreate_table\s+"([\w.]+)"/g)) tables.add(unquote(m[1]));
    }
  }
  return Array.from(tables).sort();
}
var EVERY_SERVER = /* @__PURE__ */ new Set(["Health", "ServerReflection", "Channelz"]);
var bareName = (name) => name.toLowerCase().replace(/[^a-z0-9]/g, "").replace(/(service|svc|server|api|grpc)+$/, "");
function grpcOwners(held, names) {
  const services = /* @__PURE__ */ new Map();
  for (const h of held) {
    if (EVERY_SERVER.has(h.api.name)) continue;
    services.set(h.api.name, [...services.get(h.api.name) ?? [], h]);
  }
  const owned = /* @__PURE__ */ new Map();
  for (const [name, holders] of services) {
    const alone = holders.length === 1 && holders[0].by !== null;
    const bare = bareName(name);
    const owner = alone ? holders[0].by : Array.from(names).find(([, called]) => called.some((n) => bareName(n) === bare))?.[0] ?? null;
    if (owner === null) continue;
    const { api } = holders.find((h) => h.by === owner) ?? holders[0];
    owned.set(owner, [...owned.get(owner) ?? [], api]);
  }
  return owned;
}
var FRAMEWORKS = [
  ["next", "Next.js"],
  ["@nestjs/core", "NestJS"],
  ["@remix-run/node", "Remix"],
  ["nuxt", "Nuxt"],
  ["@sveltejs/kit", "SvelteKit"],
  ["astro", "Astro"],
  ["fastify", "Fastify"],
  ["hono", "Hono"],
  ["koa", "Koa"],
  ["express", "Express"],
  ["electron", "Electron"],
  ["react-native", "React Native"],
  ["@angular/core", "Angular"],
  ["vue", "Vue"],
  ["svelte", "Svelte"],
  ["react", "React"],
  ["django", "Django"],
  ["fastapi", "FastAPI"],
  ["flask", "Flask"],
  ["github.com/gin-gonic/gin", "Gin"],
  ["github.com/labstack/echo", "Echo"],
  ["github.com/gofiber/fiber", "Fiber"],
  ["github.com/go-chi/chi", "chi"],
  ["org.springframework.boot:spring-boot-starter-webflux", "Spring WebFlux"],
  ["org.springframework.boot:spring-boot-starter-web", "Spring Boot"],
  ["org.springframework.boot:spring-boot-starter", "Spring Boot"],
  ["io.quarkus:quarkus-core", "Quarkus"],
  ["io.micronaut:micronaut-runtime", "Micronaut"],
  ["actix-web", "Actix Web"],
  ["axum", "Axum"],
  ["rocket", "Rocket"],
  ["microsoft.aspnetcore.app", "ASP.NET Core"],
  ["rails", "Ruby on Rails"],
  ["sinatra", "Sinatra"],
  ["laravel/framework", "Laravel"],
  ["symfony/framework-bundle", "Symfony"],
  ["slim/slim", "Slim"],
  ["phoenix", "Phoenix"]
];
function frameworkOf(dependencies) {
  const have = new Set(dependencies.map((d) => d.toLowerCase()));
  const matches = (lib) => have.has(lib) || /[/:]/.test(lib) && Array.from(have).some((d) => d.startsWith(`${lib}/`));
  for (const [lib, name] of FRAMEWORKS) if (matches(lib)) return name;
  return null;
}

// src/repo/analyze.ts
var DOTENV_EXAMPLE = /^\.env\.(example|sample|template|dist|defaults)$/;
var KUBERNETES_DIR = /(^|\/)(k8s|kubernetes|kube|deploy|deployment|deployments|manifests|kustomize|overlays|base)\//;
var SPRING_CONFIG = /(^|\/)(src\/main\/resources|config)\/application([-.][\w-]+)?\.(ya?ml|properties)$/;
var isCompose = (path) => /^(docker-)?compose(\.[\w-]+)?\.ya?ml$/.test(path.split("/").pop() ?? "");
var isKubernetes = (path) => KUBERNETES_DIR.test(path) && /\.ya?ml$/.test(path) && !isCompose(path) && !isHelmFile(path) && !/(^|\/)charts?\//.test(path);
var isSpringConfig = (path) => SPRING_CONFIG.test(path);
function isManifest(path) {
  const base = path.split("/").pop() ?? "";
  return base === "package.json" || base === "pnpm-workspace.yaml" || isDependencyFile(base) || isGradleSettings(path) || isAspireHost(path) || isCompose(path) || DOTENV_EXAMPLE.test(base) || isKubernetes(path) || isHelmFile(path) || isTerraformFile(path) || isSpringConfig(path) || isRulesFile(path);
}
var IGNORED_DIR = /(^|\/)(node_modules|\.git|dist|build|out|coverage|vendor|target|\.next|\.turbo|__pycache__|\.venv)(\/|$)/;
var TEST_DIR = /(^|\/)(e2e|e2e-[\w-]+|__tests__|tests?|testdata|test-data|fixtures|examples?|samples?|docs?)(\/|$)/;
var NOT_A_PART = /(^|\/)(\.[^/]+|third[-_]party|cookiecutter[^/]*|[^/]*(\{\{|<%)[^/]*|(templates?|boilerplates?|testing|__\w+__)(?=\/)|[^/]*[-_](tests?|e2e|testdata|fixtures|examples|samples|benchmarks)([-_]?\d+)*)(\/|$)/;
function isRelevantPath(path) {
  return !IGNORED_DIR.test(path);
}
var dirOf3 = (path) => path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : ".";
var inTests = (path) => path.includes("/") && TEST_DIR.test(`${dirOf3(path)}/`);
var baseName = (path) => path === "." ? "" : path.split("/").pop();
var MAX_DEPTH3 = 5;
var couldBePart = (dir) => dir === "." || dir.split("/").length <= MAX_DEPTH3 && !NOT_A_PART.test(dir);
var CODE = /\.(tsx?|jsx?|mjs|cjs|vue|svelte|py|rb|php|go|rs|java|kt|kts|scala|cs|fs|ex|exs|swift|c|cc|cpp|h|hpp|clj|erl|dart)$/;
var HELPERS = /^(\.[^/]+|tools?|scripts?|hack|contrib|dev|ci|build[-_]?tools|config|etc|misc)\//;
var ROOT_CODE_FILES = 15;
function parseJson(text2) {
  if (!text2) return null;
  try {
    return JSON.parse(text2);
  } catch {
    return null;
  }
}
function cargoPackageName(text2) {
  let inPackage = false;
  for (const raw of text2.split("\n")) {
    if (raw.length > MAX_LINE_CHARS) continue;
    const line = raw.trim();
    if (line.startsWith("[")) {
      inPackage = line === "[package]";
      continue;
    }
    if (!inPackage) continue;
    const m = /^name[ \t]*=[ \t]*"([^"]+)"/.exec(line);
    if (m) return m[1];
  }
  return void 0;
}
function modulesOf(inside2, root) {
  const prefix = root === "." ? "" : `${root}/`;
  const own = inside2.filter((f) => !TEST_DIR.test(f.slice(prefix.length)));
  const base = own.some((f) => f.startsWith(`${prefix}src/`)) ? `${prefix}src/` : prefix;
  const counts = /* @__PURE__ */ new Map();
  for (const f of own) {
    if (!f.startsWith(base)) continue;
    const rest = f.slice(base.length);
    const slash = rest.indexOf("/");
    if (slash <= 0) continue;
    const dir = rest.slice(0, slash);
    if (dir.startsWith(".")) continue;
    counts.set(dir, (counts.get(dir) ?? 0) + 1);
  }
  return Array.from(counts, ([name, n]) => ({ name, files: n })).sort((a, b) => b.files - a.files || a.name.localeCompare(b.name)).slice(0, 8);
}
function filesByFolder(files) {
  const sorted = [...files].sort();
  const from = (key) => {
    let lo = 0;
    let hi = sorted.length;
    while (lo < hi) {
      const mid = lo + hi >> 1;
      if (sorted[mid] < key) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };
  return (folder) => folder === "." ? sorted : sorted.slice(from(`${folder}/`), from(`${folder}0`));
}
function displayName(pkgName, path, repoName) {
  const name = pkgName?.replace(/^@[^/]+\//, "");
  if (/^(root|main|app|monorepo|workspace)$/.test(name ?? "")) {
    if (path === ".") return repoName;
    if (name === "root" || name === "monorepo" || name === "workspace") return baseName(path);
  }
  return name || (path === "." ? repoName : baseName(path));
}
var UNTELLING = /* @__PURE__ */ new Set(["internal", "main", "src", "app", "server", "core", "module", "root"]);
function goModuleName(module, path, repoName) {
  const name = module.split("/").filter((part) => !/^v\d+$/.test(part)).pop();
  if (!name || !UNTELLING.has(name)) return name;
  return path === "." ? repoName : baseName(path);
}
var RUNS = [
  [/(^|\/)pom\.xml$/, /spring-boot-maven-plugin|quarkus-maven-plugin/],
  [
    /(^|\/)build\.gradle(\.kts)?$/,
    /org\.springframework\.boot["'`]|com\.android\.application|\bid\s*\(?\s*["']application["']|^\s*application\s*$/m
  ]
];
var MAINS = ["Dockerfile", "src/main.rs", "main.go", "manage.py", "config.ru", "artisan"];
function kindOf2(path, pkg, files, buildFiles) {
  if (/^(packages|libs?|shared|modules)\//.test(path)) return "library";
  if (/^(apps|services|servers?|web|api|cmd)(\/|$)/.test(path)) return "app";
  const prefix = path === "." ? "" : `${path}/`;
  if (MAINS.some((file) => files.has(prefix + file))) return "app";
  if (buildFiles.some(
    (f) => f.path.endsWith(".csproj") && runsOnDotnet(f.text) || RUNS.some(([file, says]) => file.test(f.path) && says.test(f.text))
  )) {
    return "app";
  }
  const published = pkg && (pkg.publishConfig || pkg.exports || pkg.types || pkg.files || pkg.module);
  const scripts = pkg?.scripts ?? {};
  if (!published && (scripts.start || scripts.dev || scripts.serve)) return "app";
  return "library";
}
var MAX_MANIFEST_CHARS = 256 * 1024;
var MAX_LINE_CHARS = 4e3;
function readManifest(snapshot, path) {
  const text2 = snapshot.read(path);
  return text2 !== void 0 && text2.length <= MAX_MANIFEST_CHARS ? text2 : void 0;
}
var DEFAULT_HOW = {
  datastore: "reads-writes",
  cache: "caches",
  queue: "uses",
  external: "calls"
};
var TOPIC_BROKERS = /* @__PURE__ */ new Set(["kafka", "sns", "pulsar", "nats", "pubsub", "kinesis"]);
var PUBLISHING = /* @__PURE__ */ new Set([
  "PUBLISH",
  "PUBLISHER",
  "PRODUCE",
  "PRODUCER",
  "OUT",
  "OUTPUT",
  "OUTBOUND",
  "SEND",
  "SENDER",
  "EMIT",
  "DEST",
  "DESTINATION",
  "SINK"
]);
var CONSUMING = /* @__PURE__ */ new Set([
  "CONSUME",
  "CONSUMER",
  "SUBSCRIBE",
  "SUBSCRIBER",
  "SUBSCRIPTION",
  "LISTEN",
  "LISTENER",
  "IN",
  "INPUT",
  "INBOUND",
  "SOURCE",
  "RECEIVE",
  "RECEIVER",
  "WORKER"
]);
function directionOf(setting) {
  const words2 = setting.toUpperCase().split(/[^A-Z]+/);
  if (words2.some((w) => PUBLISHING.has(w))) return "publishes";
  if (words2.some((w) => CONSUMING.has(w))) return "consumes";
  return "uses";
}
var isChannelName = (value) => /^[A-Za-z][A-Za-z0-9._:/-]{0,119}$/.test(value) && !value.includes("://") && !/^(true|false|null|none|yes|no|on|off|enabled|disabled)$/i.test(value);
function rulesProblems(snapshot) {
  const rulesPath = snapshot.files.find(isRulesFile);
  if (!rulesPath) return [];
  return parseRules(readManifest(snapshot, rulesPath) ?? "").problems.map(
    (p) => p.startsWith(rulesPath) ? p : `${rulesPath}: ${p}`
  );
}
var MAX_APIS = 20;
var MAX_TABLES = 200;
var MAX_LEADS = 60;
var LEAD_ORDER = ["library", "address", "image", "unconnected"];
var isLocalOrIp = (host) => host === "localhost" || host === "0.0.0.0" || /^[\d.]+$/.test(host) || host.includes(":");
var MAX_RUNS = 60;
var DEV_COMPOSE = /[.-](dev|devel|development|test|tests|ci|e2e|local|override|debug)[.-]/;
var forReal = (file) => !isCompose(file) || file.split("/").length <= 3 && !/(^|\/)\./.test(file) && !DEV_COMPOSE.test(file);
var INFRASTRUCTURE = new Map(
  Object.entries({
    postgres: ["postgresql", "pg"],
    mysql: ["mariadb"],
    mongodb: ["mongo"],
    redis: ["valkey", "keydb"],
    memcached: [],
    kafka: ["redpanda"],
    rabbitmq: [],
    nats: [],
    elasticsearch: ["opensearch"],
    clickhouse: [],
    cassandra: ["scylla", "scylladb"],
    neo4j: [],
    influxdb: [],
    etcd: [],
    s3: ["minio"],
    qdrant: []
  }).flatMap(([id, also]) => [id, ...also].map((name) => [name, id]))
);
var ONE_OFF = /(^|[-_])(init|setup|wait|waiter|migrate|migrations?|seed|bootstrap|start[-_]dependencies)([-_]|$)/i;
var ASIDE_IMAGE = /(^|\/)(adminer|pgadmin4?|phpmyadmin|mailhog|mailpit|mailcatcher|maildev|smtp4dev|busybox|alpine|ubuntu|debian|curl|wait-for[\w-]*|dockerize|kafka-ui|akhq|redis-commander|redisinsight|mongo-express|cadvisor|watchtower|ofelia|autoheal|node|python|ruby|golang|php|openjdk|maven|gradle)(?=[:@]|$)/;
function othersThatMatter(others, owned) {
  const mine = others.filter((w) => !ONE_OFF.test(w.name) && !ASIDE_IMAGE.test(w.image));
  if (mine.length === 0) return [];
  const running = [...owned.keys(), ...mine];
  const names = new Set(running.map((w) => w.name.toLowerCase()));
  const joined = /* @__PURE__ */ new Set();
  for (const w of running) {
    const to = [
      ...w.dependsOn,
      ...w.env.flatMap(({ name, value }) => [...hostsIn(value), ...hostsNamed(name)])
    ];
    for (const raw of to) {
      const other = raw.toLowerCase();
      if (other === w.name.toLowerCase() || !names.has(other)) continue;
      joined.add(other);
      joined.add(w.name.toLowerCase());
    }
  }
  const byImage = /* @__PURE__ */ new Map();
  for (const w of mine) {
    if (!joined.has(w.name.toLowerCase())) continue;
    const key = w.image;
    byImage.set(key, [...byImage.get(key) ?? [], w]);
  }
  return Array.from(byImage.values(), (all) => [all, all[0].image]);
}
function commonName(names, image) {
  const words2 = names.map((n) => n.split(/[-_]/));
  const shared = words2[0].filter((word, i) => words2.every((w) => w[i] === word));
  const start = words2[0].slice(0, shared.length);
  if (start.length > 0 && start.every((word, i) => word === shared[i])) return start.join("-");
  const name = image.replace(/[:@].*$/, "").split("/").pop();
  const variable = /^\$\{?(\w+?)(_IMAGE)?\}?$/.exec(name);
  return variable ? variable[1].toLowerCase().replace(/_/g, "-") : name;
}
var ADDRESS = /^(?:NEXT_PUBLIC_|VITE_|REACT_APP_)?([A-Z][A-Z0-9_]*?)_(?:(?:SERVICE|SERVER|API|GRPC|HTTP|BASE)_)*(?:ADDR|ADDRESS|HOST|HOSTNAME|URL|URI|ENDPOINT)$/;
function hostsNamed(setting) {
  const name = ADDRESS.exec(setting)?.[1].toLowerCase().replace(/_/g, "-");
  if (!name) return [];
  const plain = name.replace(/-/g, "");
  return Array.from(/* @__PURE__ */ new Set([name, plain, `${name}-service`, `${plain}service`]));
}
function sourcesToRead(snapshot) {
  return analyzeRepoWithLeads(snapshot).sources;
}
function analyzeRepoWithLeads(snapshot) {
  const rulesPath = snapshot.files.find(isRulesFile);
  const repoRules = rulesPath ? parseRules(readManifest(snapshot, rulesPath) ?? "").rules : null;
  const rules = repoRules ? mergeRules(BUILTIN_RULES, repoRules) : BUILTIN_RULES;
  const files = snapshot.files.filter((f) => isRelevantPath(f) && !isIgnored(rules, f));
  const fileSet = new Set(files);
  const found = /* @__PURE__ */ new Map();
  const entry = (dir) => {
    let f = found.get(dir);
    if (!f) {
      f = { path: dir, pkg: null, buildFiles: [], folders: /* @__PURE__ */ new Set() };
      found.set(dir, f);
    }
    return f;
  };
  for (const f of files) {
    const base = f.split("/").pop();
    const dir = dirOf3(f);
    if (inTests(f) || !couldBePart(dir)) continue;
    if (base === "package.json") {
      const c = entry(dir);
      c.pkg = parseJson(readManifest(snapshot, f));
      c.buildFiles.push(f);
    } else if (base === "go.mod") {
      const text2 = readManifest(snapshot, f) ?? "";
      const c = entry(dir);
      c.goModule = /^module[ \t]+(\S+)/m.exec(text2)?.[1];
      c.buildFiles.push(f);
    } else if (base === "Cargo.toml") {
      const name = cargoPackageName(readManifest(snapshot, f) ?? "");
      if (name || found.has(dir)) {
        const c = entry(dir);
        c.cargoName = name;
        c.buildFiles.push(f);
      }
    } else if (base === "pyproject.toml") {
      const name = /^[ \t]*name[ \t]*=[ \t]*"([^"\n]+)"/m.exec(
        readManifest(snapshot, f) ?? ""
      )?.[1];
      const c = entry(dir);
      if (name && !c.pkg) c.pkg = { name };
      c.buildFiles.push(f);
    } else if (isDependencyFile(base)) {
      const text2 = readManifest(snapshot, f) ?? "";
      if (base.endsWith(".csproj") && isAspireHostProject(text2)) continue;
      const c = entry(dir);
      c.buildName ??= nameIn(base, text2);
      c.buildFiles.push(f);
      for (const other of projectReferences(text2)) c.folders.add(dirOf3(normalizePath(dir, other)));
    }
  }
  for (const settings of files.filter((f) => isGradleSettings(f) && !inTests(f))) {
    const top = dirOf3(settings);
    const modules = gradleModules(readManifest(snapshot, settings) ?? "");
    const folderOf = (module) => {
      const dir = modules.get(module);
      return dir === void 0 ? void 0 : normalizePath(top, dir);
    };
    const withFiles = /* @__PURE__ */ new Set();
    for (const f of files) {
      for (let dir = dirOf3(f); dir !== "."; dir = dirOf3(dir)) {
        if (withFiles.has(dir)) break;
        withFiles.add(dir);
      }
    }
    const rootBuild = ["build.gradle", "build.gradle.kts"].map((name) => normalizePath(top, name)).find((f) => fileSet.has(f));
    const blocks2 = gradleProjectBlocks(rootBuild && readManifest(snapshot, rootBuild) || "");
    for (const module of modules.keys()) {
      const dir = folderOf(module);
      if (dir === top || !withFiles.has(dir) || !couldBePart(dir) || inTests(`${dir}/x`)) continue;
      const c = entry(dir);
      const own = ["build.gradle", "build.gradle.kts"].map((name) => `${dir}/${name}`).find((f) => fileSet.has(f));
      const said = `${blocks2.get(module) ?? ""}
${own && readManifest(snapshot, own) || ""}`;
      for (const other of gradleProjectDeps(said)) {
        const target = folderOf(other);
        if (target && target !== dir) c.folders.add(target);
      }
    }
  }
  for (const c of Array.from(found.values())) {
    if (!c.goModule) continue;
    for (const program of goPrograms(files, c.path)) {
      if (inTests(`${program}/x`) || !couldBePart(program)) continue;
      const own = entry(program);
      if (own.buildFiles.length > 0) continue;
      own.programOf = c.path;
      own.folders.add(c.path);
    }
  }
  for (const c of Array.from(found.values())) {
    if (/\{\{|<%|\$\{/.test(c.pkg?.name ?? c.buildName ?? "")) found.delete(c.path);
  }
  for (const declared of rules.components) {
    entry(declared.path).declared = { name: declared.name, kind: declared.kind };
  }
  const root = found.get(".");
  if (root && found.size > 1 && !root.declared) {
    let own = 0;
    for (const f of files) {
      if (!CODE.test(f) || !f.includes("/") || inTests(f) || HELPERS.test(f)) continue;
      let dir = dirOf3(f);
      while (dir !== "." && !(found.has(dir) && !found.get(dir).programOf)) dir = dirOf3(dir);
      if (dir === "." && couldBePart(dirOf3(f)) && ++own >= ROOT_CODE_FILES) break;
    }
    if (own < ROOT_CODE_FILES) {
      found.delete(".");
      for (const c of found.values()) c.folders.delete(".");
    }
  }
  const byPackageName = /* @__PURE__ */ new Map();
  for (const c of found.values()) {
    if (c.pkg?.name) byPackageName.set(c.pkg.name, c.path);
    if (c.goModule) byPackageName.set(c.goModule, c.path);
    if (c.cargoName) byPackageName.set(c.cargoName, c.path);
    for (const file of c.buildFiles.filter((f) => f.endsWith("pom.xml"))) {
      const text2 = readManifest(snapshot, file) ?? "";
      const [group, artifact] = [groupIn(text2), nameIn("pom.xml", text2)];
      if (group && artifact) byPackageName.set(`${group}:${artifact}`.toLowerCase(), c.path);
    }
  }
  const leads = /* @__PURE__ */ new Map();
  const lead = (l) => {
    const key = `${l.kind}|${l.component}|${l.subject}`;
    if (!leads.has(key)) leads.set(key, l);
  };
  const owner = snapshot.owner?.toLowerCase();
  const ownScopes = /* @__PURE__ */ new Set();
  const ownModulePrefixes = /* @__PURE__ */ new Set();
  const ownGroups = /* @__PURE__ */ new Set();
  for (const c of found.values()) {
    const scope = /^(@[^/]+)\//.exec(c.pkg?.name ?? "")?.[1];
    if (scope) ownScopes.add(scope.toLowerCase());
    if (c.goModule)
      ownModulePrefixes.add(c.goModule.split("/").slice(0, 2).join("/").toLowerCase());
    for (const file of c.buildFiles) {
      if (!file.endsWith("pom.xml")) continue;
      const group = groupIn(readManifest(snapshot, file) ?? "");
      if (group) ownGroups.add(group.split(".").slice(0, 2).join(".").toLowerCase());
    }
  }
  const inHouse = (dep) => {
    const d = dep.toLowerCase();
    if (isInternalPackage(rules, dep)) return true;
    const scope = /^(@[^/]+)\//.exec(d)?.[1];
    if (scope) return ownScopes.has(scope) || !!owner && scope === `@${owner}`;
    if (d.includes(":")) {
      const group = d.split(":")[0];
      return Array.from(ownGroups).some((g) => group === g || group.startsWith(`${g}.`)) || !!owner && group.split(".").includes(owner);
    }
    if (d.includes("/")) {
      const prefix = d.split("/").slice(0, 2).join("/");
      return ownModulePrefixes.has(prefix) || !!owner && d.split("/")[1] === owner;
    }
    return !!owner && (d.startsWith(`${owner}-`) || d.startsWith(`${owner}_`) || d.startsWith(`${owner}.`));
  };
  const privateImage = (image) => {
    const first = image.split("/")[0].toLowerCase();
    return image.includes("/") && (first.includes(".") || first.includes(":")) || !!owner && first === owner;
  };
  const resources = /* @__PURE__ */ new Map();
  const links = /* @__PURE__ */ new Map();
  const deps = /* @__PURE__ */ new Map();
  const link = (from, to, how, evidence) => {
    let mine = links.get(from);
    if (!mine) links.set(from, mine = /* @__PURE__ */ new Map());
    const key = `${how} ${to}`;
    const existing = mine.get(key);
    if (existing) {
      if (existing.evidence.length < 5 && !existing.evidence.includes(evidence)) {
        existing.evidence.push(evidence);
      }
    } else {
      mine.set(key, { to, how, evidence: [evidence] });
    }
  };
  const isItself = (t) => t.id === snapshot.name.toLowerCase();
  const technology = (t) => {
    if (!resources.has(t.id)) resources.set(t.id, { id: t.id, name: t.name, kind: t.kind });
    return t.id;
  };
  const channel = (t, name, detail) => {
    const id = `${t.id}/${name}`;
    if (!resources.has(id)) {
      resources.set(id, {
        id,
        name,
        kind: detail === "database" ? "datastore" : "queue",
        technology: t.name,
        detail,
        on: t.id
      });
    }
    return id;
  };
  const filesIn = filesByFolder(files);
  const components = [];
  const provides = { packages: [], hosts: [], images: [] };
  const libraries = /* @__PURE__ */ new Map();
  for (const c of found.values()) {
    const internal = /* @__PURE__ */ new Set();
    deps.set(c.path, internal);
    const pkg = c.pkg;
    const workspaceDev = Object.entries(pkg?.devDependencies ?? {}).filter(([, v]) => v.startsWith("workspace:")).map(([k]) => k);
    for (const file of c.buildFiles) {
      const base = file.split("/").pop();
      const names = dependenciesIn(base, readManifest(snapshot, file) ?? "");
      libraries.set(c.path, [...libraries.get(c.path) ?? [], ...names]);
      if (base === "package.json") names.push(...workspaceDev);
      for (const dep of names) {
        const internalPath = byPackageName.get(dep);
        if (internalPath && internalPath !== c.path) {
          internal.add(internalPath);
          continue;
        }
        const t = technologyForPackage(rules, dep);
        if (t && isItself(t)) continue;
        if (t) link(c.path, technology(t), DEFAULT_HOW[t.kind], `${file}: ${dep}`);
        else if (inHouse(dep))
          lead({ kind: "library", component: c.path, subject: dep, where: file });
      }
    }
    for (const dir of c.folders) if (dir !== c.path && found.has(dir)) internal.add(dir);
    if (c.goModule) {
      const text2 = readManifest(snapshot, c.path === "." ? "go.mod" : `${c.path}/go.mod`) ?? "";
      for (const [mod, path] of byPackageName) {
        if (path !== c.path && new RegExp(`\\b${mod.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(text2)) {
          internal.add(path);
        }
      }
    }
    const published = new Set([pkg?.name, c.goModule, c.cargoName].filter((n) => !!n));
    for (const file of c.buildFiles.filter((f) => f.endsWith("pom.xml"))) {
      const text2 = readManifest(snapshot, file) ?? "";
      const group = groupIn(text2);
      const artifact = nameIn("pom.xml", text2);
      if (group && artifact) published.add(`${group}:${artifact}`.toLowerCase());
    }
    for (const name of published) provides.packages.push({ name, component: c.path });
    components.push({
      id: c.path,
      name: c.declared?.name ?? displayName(
        pkg?.name ?? c.cargoName ?? c.buildName ?? (c.goModule && goModuleName(c.goModule, c.path, snapshot.name)),
        c.path,
        snapshot.name
      ),
      path: c.path,
      kind: c.declared?.kind ?? (c.programOf !== void 0 ? "app" : kindOf2(
        c.path,
        pkg,
        fileSet,
        c.buildFiles.map((f) => ({ path: f, text: readManifest(snapshot, f) ?? "" }))
      )),
      description: pkg?.description?.trim() || null,
      modules: modulesOf(filesIn(c.path), c.path),
      dependsOn: [],
      uses: []
    });
  }
  const workloads = [];
  const extended = (w) => {
    if (!w.extends) return w;
    const from = w.extends.file ? normalizePath(dirOf3(w.file), w.extends.file) : w.file;
    const base = composeWorkloads(readManifest(snapshot, from) ?? "", from).find(
      (b) => b.name === w.extends.service
    );
    if (!base) return w;
    return {
      ...w,
      image: w.image ?? base.image,
      build: w.build ?? base.build,
      env: [...w.env, ...base.env],
      dependsOn: [...w.dependsOn, ...base.dependsOn]
    };
  };
  const manifestsIn = /* @__PURE__ */ new Map();
  const chartDirs = files.filter(isChartFile).map(dirOf3);
  const inChart = (f) => chartDirs.some((d) => d === "." || f.startsWith(`${d}/`));
  for (const f of files) {
    if (inTests(f)) continue;
    if (isCompose(f)) {
      for (const own of composeWorkloads(readManifest(snapshot, f) ?? "", f)) {
        const w = extended(own);
        const build = w.build ? normalizePath(dirOf3(f), w.build) : null;
        const at2 = build && w.dockerfile ? normalizePath(build, w.dockerfile) : void 0;
        workloads.push({ ...w, build, ...at2 ? { dockerfile: at2 } : {} });
      }
    } else if (isKubernetes(f) && !inChart(f)) {
      const text2 = readManifest(snapshot, f) ?? "";
      manifestsIn.set(dirOf3(f), [...manifestsIn.get(dirOf3(f)) ?? [], { text: text2, file: f }]);
    }
  }
  for (const manifests of manifestsIn.values()) workloads.push(...manifestWorkloads(manifests));
  const helm = helmWorkloads(
    files.filter((f) => isHelmFile(f) && !inTests(f)),
    (f) => readManifest(snapshot, f),
    (image) => technologyForImage(rules, image) !== null
  );
  workloads.push(...helm.workloads);
  const projectDir = /* @__PURE__ */ new Map();
  for (const f of files) {
    if (f.endsWith(".csproj"))
      projectDir.set(
        f.split("/").pop().replace(/\.csproj$/, "").replace(/\W/g, "_"),
        dirOf3(f)
      );
  }
  for (const f of files) {
    if (!isAspireHost(f) || inTests(f)) continue;
    const parts = aspireParts(readManifest(snapshot, f) ?? "");
    const byName2 = new Map(parts.map((part) => [part.name, part]));
    for (const part of parts) {
      const source = part.project && projectDir.get(part.project) || part.folder && normalizePath(dirOf3(f), part.folder);
      if (!source && !part.runs) continue;
      const given = part.references.map((name) => byName2.get(name));
      workloads.push({
        name: part.name,
        aliases: [],
        image: null,
        build: null,
        env: [],
        dependsOn: given.filter((g) => !g.technology).map((g) => g.name),
        file: f,
        ...source ? { source } : { deployed: true },
        uses: given.flatMap(
          (g) => g.technology ? [
            {
              technology: g.technology,
              ...g.database ? { name: g.database } : {},
              setting: g.name
            }
          ] : []
        )
      });
    }
  }
  const terraform = terraformWorkloads(
    files.filter((f) => isTerraformFile(f) && !inTests(f)),
    (f) => readManifest(snapshot, f)
  );
  workloads.push(...terraform.workloads);
  for (const id of terraform.technologies) {
    const t = rules.technologies.find((r) => r.id === id);
    if (t) technology(t);
  }
  const holding = (path) => components.filter((c) => c.path !== "." && (c.path === path || path.startsWith(`${c.path}/`))).sort((a, b) => b.path.length - a.path.length)[0];
  const dockerDirs = /* @__PURE__ */ new Map();
  for (const f of files) {
    const dir = dirOf3(f);
    if (dir === "." || !/^Dockerfile(\.[\w-]+)?$/.test(f.split("/").pop())) continue;
    if (!inTests(f) && couldBePart(dir) && !dockerDirs.has(baseName(dir).toLowerCase()))
      dockerDirs.set(baseName(dir).toLowerCase(), dir);
  }
  const fromDocker = (dir) => {
    const comp = {
      id: dir,
      name: baseName(dir),
      path: dir,
      kind: "app",
      description: null,
      modules: modulesOf(filesIn(dir), dir),
      dependsOn: [],
      uses: []
    };
    components.push(comp);
    deps.set(dir, /* @__PURE__ */ new Set());
    entry(dir);
    return comp;
  };
  const componentOf = (w, fresh = true) => {
    const { source } = w;
    const home = source && (holding(source) ?? components.find((c) => c.path === source || c.path === "."));
    if (home) return home;
    const dockerDir = w.dockerfile ? dirOf3(w.dockerfile) : ".";
    if (dockerDir !== "." && dockerDir !== w.build) {
      const here = holding(dockerDir) ?? components.find((c) => c.path.startsWith(`${dockerDir}/`));
      if (here) return here;
    }
    if (w.build && w.build !== ".") {
      const ctx = w.build;
      const here = components.find((c) => c.path === ctx) ?? components.find((c) => c.path.startsWith(`${ctx}/`) || ctx.startsWith(`${c.path}/`));
      if (here) return here;
      const dir2 = dockerDirs.get(baseName(ctx).toLowerCase());
      return dir2 === ctx && fresh ? fromDocker(ctx) : void 0;
    }
    const imageName = w.image?.replace(/[:@].*$/, "").split("/").pop()?.toLowerCase();
    const names = [w.name, ...w.names ?? [], imageName].flatMap(
      (n) => n ? [n.toLowerCase()] : []
    );
    const named3 = components.find(
      (c) => names.includes(c.name.toLowerCase()) || names.includes(baseName(c.path).toLowerCase())
    );
    if (named3) return named3;
    const dir = names.map((n) => dockerDirs.get(n)).find((d) => d !== void 0);
    if (dir && !holding(dir)) return fresh ? fromDocker(dir) : void 0;
    return (
      // Its chart is in the component's own folder
      components.find((c) => w.chart && c.path !== "." && w.chart.startsWith(`${c.path}/`)) ?? // Built from the whole repository, or its own image: the program at its root
      (w.build === "." || imageName === snapshot.name.toLowerCase() ? components.find((c) => c.path === ".") : void 0)
    );
  };
  const hostToComponent = /* @__PURE__ */ new Map();
  const hostToTech = /* @__PURE__ */ new Map();
  const hostImage = /* @__PURE__ */ new Map();
  const workloadOwner = /* @__PURE__ */ new Map();
  const runsAs = /* @__PURE__ */ new Map();
  const runs = (w, comp) => {
    comp.kind = "app";
    workloadOwner.set(w, comp);
    if (forReal(w.file)) runsAs.set(comp, (runsAs.get(comp) ?? /* @__PURE__ */ new Set()).add(w.name));
    for (const h of [w.name, ...w.aliases]) {
      if (!hostToComponent.has(h.toLowerCase())) hostToComponent.set(h.toLowerCase(), comp.id);
    }
  };
  const others = [];
  const technologyRun = (w) => {
    const called = (name) => {
      const id = INFRASTRUCTURE.get(name.toLowerCase());
      return rules.technologies.find((t) => t.id === id) ?? null;
    };
    if (!w.build) {
      const variable = /^\$\{?([A-Z][A-Z0-9]*)[A-Z0-9_]*_IMAGE\}?$/.exec(w.image ?? "")?.[1];
      return w.image && technologyForImage(rules, w.image) || (variable ? called(variable) : null);
    }
    return componentOf(w, false) ? null : called(w.name);
  };
  for (const w of workloads) {
    const tech = technologyRun(w);
    const hosts = [w.name, ...w.aliases].map((h) => h.toLowerCase());
    if (tech) {
      technology(tech);
      for (const h of hosts) hostToTech.set(h, tech);
      continue;
    }
    let comp = componentOf(w);
    const unexplained = !comp && !!w.image && !w.build && privateImage(w.image);
    const ownId = `${w.file}#${w.name}`;
    comp ??= components.find((c) => c.id === ownId);
    if (!comp && !w.build && w.deployed) {
      comp = {
        id: ownId,
        name: w.names?.[0] ?? w.name,
        path: w.file,
        kind: "app",
        description: w.image ? `Runs ${w.image}` : null,
        modules: [],
        dependsOn: [],
        uses: []
      };
      components.push(comp);
      deps.set(comp.id, /* @__PURE__ */ new Set());
    }
    if (unexplained) {
      lead({ kind: "image", component: comp?.id ?? null, subject: w.image, where: w.file });
      for (const h of hosts) hostImage.set(h, w.image);
    }
    if (!comp) {
      if (w.image && !w.build && isCompose(w.file) && forReal(w.file)) others.push(w);
      continue;
    }
    runs(w, comp);
    if (w.build && w.image) {
      provides.images.push({
        name: w.image.replace(/[:@].*$/, "").toLowerCase(),
        component: comp.id
      });
    }
  }
  for (const [comps, image] of othersThatMatter(others, workloadOwner)) {
    const name = comps.length > 1 ? commonName(
      comps.map((w) => w.name),
      image
    ) : comps[0].name;
    const id = `${comps[0].file}#${name}`;
    const same2 = components.find(
      (c) => c.name.toLowerCase() === name.toLowerCase() && c.id.includes("#")
    );
    if (same2) {
      for (const w of comps) runs(w, same2);
      continue;
    }
    const shown = image.includes("$") ? null : image;
    const comp = {
      id,
      name,
      path: comps[0].file,
      kind: "app",
      description: shown ? `Runs ${shown}` : null,
      modules: [],
      dependsOn: [],
      uses: []
    };
    components.push(comp);
    deps.set(id, /* @__PURE__ */ new Set());
    for (const w of comps) runs(w, comp);
  }
  for (const [comp, names] of runsAs) {
    if (names.size > 1) comp.runs = Array.from(names).sort().slice(0, MAX_RUNS);
    const [only] = names;
    if (names.size === 1 && only === baseName(comp.path) && !found.get(comp.path)?.declared)
      comp.name = only;
  }
  for (const [name, component] of hostToComponent) provides.hosts.push({ name, component });
  const queueTechsOf = (compId) => rules.technologies.filter(
    (t) => t.kind === "queue" && Array.from(links.get(compId)?.values() ?? []).some(
      (l) => l.to === t.id || resources.get(l.to)?.on === t.id
    )
  );
  const settingsOf = /* @__PURE__ */ new Map();
  const applySetting = (comp, name, value, where) => {
    const known = settingsOf.get(comp.id) ?? /* @__PURE__ */ new Map();
    settingsOf.set(comp.id, known);
    if (value && !known.has(name)) known.set(name, value);
    const evidence = `${where}: ${name}`;
    const hosts = hostsIn(value);
    for (const h of hosts) {
      const target = hostToComponent.get(h);
      if (target && target !== comp.id) {
        link(comp.id, target, "calls", evidence);
        deps.get(comp.id)?.add(target);
      }
    }
    const unsaid = hosts.length === 0 && (!value.trim() || value.includes("$"));
    const meant = unsaid ? hostsNamed(name) : [];
    const callee = meant.map((h) => hostToComponent.get(h)).find((id) => id !== void 0);
    if (callee && callee !== comp.id) {
      link(comp.id, callee, "calls", evidence);
      deps.get(comp.id)?.add(callee);
      return;
    }
    const tech = technologyForScheme(rules, value) ?? [...hosts, ...meant].map((h) => hostToTech.get(h)).find((t) => !!t) ?? technologyForEnv(rules, name);
    const guess = !value.trim() && tech?.kind === "datastore";
    const hasDatabase = () => Array.from(links.get(comp.id)?.values() ?? []).some(
      (l) => resources.get(l.to)?.kind === "datastore"
    );
    if (tech && guess && hasDatabase()) return;
    if (tech) {
      const db = tech.kind === "datastore" ? databaseIn(value) : null;
      if (db && !/(^|[-_])tests?(ing|db)?$|^test[-_]/i.test(db))
        link(comp.id, channel(tech, db, "database"), "reads-writes", evidence);
      else link(comp.id, technology(tech), DEFAULT_HOW[tech.kind], evidence);
    } else {
      for (const h of hosts) {
        if (hostToComponent.has(h) || isLocalOrIp(h)) continue;
        const image = hostImage.get(h);
        lead({
          kind: "address",
          component: comp.id,
          subject: name,
          where,
          host: h,
          ...image ? { image } : {}
        });
      }
    }
    const value1 = value.trim();
    if (!isChannelName(value1)) return;
    const candidates = rules.technologies.filter(
      (t) => t.kind === "queue" && t.topicEnv?.some((p) => matchWildcard(p, name))
    );
    if (candidates.length === 0) return;
    const used2 = queueTechsOf(comp.id);
    const broker = candidates.find((t) => used2.includes(t)) ?? (used2.length === 0 ? candidates[0] : null);
    if (!broker) return;
    const detail = TOPIC_BROKERS.has(broker.id) ? "topic" : "queue";
    link(comp.id, channel(broker, value1, detail), directionOf(name), evidence);
  };
  const applyAll = (comp, pairs, where) => {
    for (const { name, value } of pairs) applySetting(comp, name, value, where);
  };
  for (const [w, comp] of workloadOwner) {
    applyAll(comp, w.env, w.file);
    for (const use of w.uses ?? []) {
      const t = rules.technologies.find((r) => r.id === use.technology);
      if (!t) continue;
      const evidence = `${w.file}: ${use.setting}`;
      if (!use.name || !isChannelName(use.name)) {
        link(comp.id, technology(t), use.how ?? DEFAULT_HOW[t.kind], evidence);
      } else if (t.kind === "datastore") {
        link(comp.id, channel(t, use.name, "database"), DEFAULT_HOW[t.kind], evidence);
      } else {
        const detail = TOPIC_BROKERS.has(t.id) ? "topic" : "queue";
        link(comp.id, channel(t, use.name, detail), use.how ?? directionOf(use.setting), evidence);
      }
    }
    for (const d of w.dependsOn) {
      const tech = hostToTech.get(d.toLowerCase());
      if (tech)
        link(comp.id, technology(tech), DEFAULT_HOW[tech.kind], `${w.file}: depends_on ${d}`);
      const other = hostToComponent.get(d.toLowerCase());
      if (other && other !== comp.id) deps.get(comp.id)?.add(other);
    }
  }
  for (const f of files) {
    if (inTests(f)) continue;
    const base = f.split("/").pop();
    const settings = DOTENV_EXAMPLE.test(base) ? dotenvPairs(readManifest(snapshot, f) ?? "") : isSpringConfig(f) ? springPairs(base, readManifest(snapshot, f) ?? "") : null;
    if (!settings) continue;
    const owner2 = components.filter((c) => !c.id.includes("#") && (c.path === "." || f.startsWith(`${c.path}/`))).sort((x, y) => y.path.length - x.path.length)[0];
    if (owner2) applyAll(owner2, settings, f);
  }
  const bySpecificity = components.filter((c) => found.has(c.path)).sort((a, b) => b.path.length - a.path.length);
  const atPath = new Map(bySpecificity.map((c) => [c.path, c]));
  const ownerOf = (file) => {
    for (let dir = dirOf3(file); ; dir = dirOf3(dir)) {
      const here = atPath.get(dir);
      if (here || dir === ".") return here;
    }
  };
  const brokersOf = /* @__PURE__ */ new Map();
  for (const c of bySpecificity) {
    const uses = Array.from(
      links.get(c.id)?.values() ?? [],
      (l) => resources.get(l.to)?.on ?? l.to
    );
    const brokers = new Set(uses.filter((id) => SOURCE_BROKERS.has(id)));
    if (brokers.size > 0) brokersOf.set(c, brokers);
  }
  const readFor = /* @__PURE__ */ new Map();
  if (brokersOf.size > 0) {
    const sharedBy = /* @__PURE__ */ new Map();
    for (const c of brokersOf.keys()) {
      for (const d of deps.get(c.id) ?? []) sharedBy.set(d, [...sharedBy.get(d) ?? [], c]);
    }
    for (const f of files) {
      if (!isServiceSource(f)) continue;
      const owner2 = ownerOf(f);
      if (!owner2) continue;
      const inside2 = owner2.path === "." ? f : f.slice(owner2.path.length + 1);
      const readers = brokersOf.has(owner2) ? [owner2] : /topic|queue|event|channel|messag|constant/i.test(inside2) ? sharedBy.get(owner2.id) ?? [] : [];
      for (const c of readers) {
        const mine = readFor.get(c);
        if (mine) mine.push(f);
        else readFor.set(c, [f]);
      }
    }
  }
  const sources = /* @__PURE__ */ new Set();
  if (rules.source !== false) {
    const likely = (f) => MESSAGING_PATH.test(f) ? 0 : 1;
    const queues = Array.from(
      readFor.values(),
      (own) => own.map((path) => ({ path, likely: likely(path), depth: path.split("/").length })).sort((a, b) => a.likely - b.likely || a.depth - b.depth || (a.path < b.path ? -1 : 1)).map((f) => f.path)
    );
    const most = Math.max(0, ...queues.map((q) => q.length));
    for (let i = 0; i < most && sources.size < MAX_SOURCE_FILES; i++) {
      for (const q of queues) {
        if (i < q.length && sources.size < MAX_SOURCE_FILES) sources.add(q[i]);
      }
    }
    const also = new Set(snapshot.alsoRead);
    if (also.size > 0) {
      for (const q of queues) for (const f of q) if (also.has(f)) sources.add(f);
    }
  }
  const facts = /* @__PURE__ */ new Map();
  for (const f of sources) {
    const text2 = snapshot.read(f);
    if (text2 !== void 0 && text2.length <= MAX_SOURCE_CHARS) facts.set(f, readSource(f, text2));
  }
  for (const [comp, mine] of readFor) {
    const read = mine.flatMap((path) => {
      const said = facts.get(path);
      return said ? [{ path, facts: said }] : [];
    });
    if (read.length < mine.length) comp.unread = true;
    const brokers = brokersOf.get(comp);
    const isOwn = (path) => ownerOf(path) === comp;
    for (const use of channelsIn(read, settingsOf.get(comp.id) ?? /* @__PURE__ */ new Map(), isOwn)) {
      const id = use.on.find((b) => brokers.has(b));
      const broker = id && rules.technologies.find((t) => t.id === id);
      if (!broker || !isChannelName(use.name)) continue;
      const detail = TOPIC_BROKERS.has(broker.id) ? "topic" : "queue";
      link(comp.id, channel(broker, use.name, detail), use.how, `${use.path}: ${use.at}`);
    }
  }
  const used = /* @__PURE__ */ new Set();
  for (const comp of components) {
    const mine = Array.from(links.get(comp.id)?.values() ?? []);
    const specificOn = new Set(mine.map((l) => resources.get(l.to)?.on).filter(Boolean));
    const directed = new Set(mine.filter((l) => l.how !== "uses").map((l) => l.to));
    const kept = mine.filter((l) => !specificOn.has(l.to)).filter((l) => l.how !== "uses" || !directed.has(l.to)).sort((x, y) => x.to.localeCompare(y.to) || x.how.localeCompare(y.how));
    comp.links = kept;
    comp.uses = Array.from(
      new Set(kept.filter((l) => resources.has(l.to)).map((l) => l.to))
    ).sort();
    for (const u of comp.uses) used.add(u);
    comp.dependsOn = Array.from(deps.get(comp.id) ?? []).filter((d) => d !== comp.id).sort();
  }
  const described = /* @__PURE__ */ new Map();
  const grpc = [];
  for (const f of files) {
    if (!isSchemaFile(f) || inTests(f)) continue;
    const owner2 = ownerOf(f) ?? null;
    const proto = /\.proto$/i.test(f);
    const text2 = owner2 || proto ? snapshot.read(f) : void 0;
    if (text2 === void 0) continue;
    if (proto) for (const api of apisIn(f, text2)) grpc.push({ by: owner2, api });
    else if (owner2) described.set(owner2, [...described.get(owner2) ?? [], { path: f, text: text2 }]);
  }
  const grpcOf = grpcOwners(
    grpc,
    new Map(components.map((c) => [c, [c.name, baseName(c.path), ...c.runs ?? []]]))
  );
  for (const comp of components) {
    const framework = frameworkOf(libraries.get(comp.path) ?? []);
    if (framework) comp.framework = framework;
    const mine = described.get(comp) ?? [];
    const apis = [
      ...mine.flatMap((d) => apisIn(d.path, d.text)),
      ...grpcOf.get(comp) ?? []
    ].slice(0, MAX_APIS);
    if (apis.length > 0) comp.apis = apis;
    const tables = tablesIn(mine).slice(0, MAX_TABLES);
    if (tables.length > 0) comp.tables = tables;
  }
  const siblings = /* @__PURE__ */ new Map();
  for (const c of components) {
    if (c.path === "." || c.id.includes("#")) continue;
    const parent = dirOf3(c.path);
    siblings.set(parent, [...siblings.get(parent) ?? [], c]);
  }
  const plain = (name) => name.toLowerCase().replace(/[^a-z0-9]/g, "");
  for (const [parent, side] of siblings) {
    if (parent === ".") continue;
    const longer = side.filter(
      (c) => c.name.length > baseName(c.path).length + 1 && plain(c.name).endsWith(plain(baseName(c.path))) && !found.get(c.path)?.declared?.name
    );
    if (longer.length < 4 || longer.length < side.length * 0.7) continue;
    for (const c of longer) c.name = baseName(c.path);
    for (const c of components) {
      const inside2 = c.path.startsWith(`${parent}/`) ? c.path.slice(parent.length + 1) : "";
      if (inside2.includes("/") && !c.id.includes("#") && plain(c.name).endsWith(plain(inside2)))
        c.name = inside2.replace(/\//g, "-");
    }
  }
  const byName = /* @__PURE__ */ new Map();
  for (const c of components)
    byName.set(c.name.toLowerCase(), [...byName.get(c.name.toLowerCase()) ?? [], c]);
  for (const alike of byName.values()) {
    if (alike.length < 2) continue;
    const apps = alike.filter((c) => c.kind === "app");
    for (const c of alike) {
      if (found.get(c.path)?.declared?.name || c.id.includes("#")) continue;
      if (apps.length === 1 && c === apps[0]) continue;
      const parent = baseName(dirOf3(c.path));
      if (parent) c.name = `${parent}/${c.name}`;
    }
    const still = alike.filter((c) => alike.some((o) => o !== c && o.name === c.name));
    for (const c of still) if (!c.id.includes("#")) c.name = c.path;
  }
  components.sort(
    (a, b) => a.kind === b.kind ? a.path.localeCompare(b.path) : a.kind === "app" ? -1 : 1
  );
  const dependedOn = new Set(components.flatMap((c) => c.dependsOn));
  for (const c of components) {
    if (c.kind === "app" && !c.links?.length && !c.dependsOn.length && !dependedOn.has(c.id)) {
      lead({ kind: "unconnected", component: c.id, subject: c.name, where: c.path });
    }
  }
  const missed = files.filter(
    (f) => isManifest(f) && !inTests(f) && readManifest(snapshot, f) === void 0
  );
  const unread = /* @__PURE__ */ new Set();
  for (const f of missed) {
    if (isRulesFile(f)) unread.add(EVERYTHING);
    else if (isKubernetes(f)) unread.add(dirOf3(f) === "." ? f : `${dirOf3(f)}/`);
    else if (!isHelmFile(f) && !isTerraformFile(f)) unread.add(f);
  }
  if (!helm.complete || missed.some(isHelmFile))
    for (const d of chartDirs) unread.add(d === "." ? EVERYTHING : `${d}/`);
  if (!terraform.complete || missed.some(isTerraformFile)) unread.add("*.tf");
  if (snapshot.partial) unread.add(EVERYTHING);
  if (unread.size > 0) {
    for (const l of leads.values()) {
      if (l.kind !== "address" || !l.component) continue;
      const comp = components.find((c) => c.id === l.component);
      if (comp) (comp.unexplained ??= []).push(`${l.where}: ${l.subject}`);
    }
  }
  const model = {
    name: snapshot.name,
    ...unread.size > 0 ? { unread: shortened(unread) } : {},
    components,
    // Running infrastructure nobody uses still shows (a database in compose), unless
    // its databases or topics already stand for it
    resources: Array.from(resources.values()).filter(
      (r) => used.has(r.id) || !r.on && !Array.from(resources.values()).some((o) => o.on === r.id && used.has(o.id))
    ).sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id)),
    provides,
    refers: {
      hosts: Array.from(leads.values()).filter((l) => l.kind === "address" && l.component && l.host).map((l) => ({
        host: l.host,
        component: l.component,
        setting: l.subject,
        where: l.where,
        ...l.image ? { image: l.image } : {}
      })),
      packages: Array.from(leads.values()).filter((l) => l.kind === "library" && l.component).map((l) => ({ name: l.subject, component: l.component, where: l.where }))
    }
  };
  return {
    model,
    leads: Array.from(leads.values()).sort((a, b) => LEAD_ORDER.indexOf(a.kind) - LEAD_ORDER.indexOf(b.kind)).slice(0, MAX_LEADS),
    sources: Array.from(sources)
  };
}

// src/repo/local.ts
var CHECK_FORMAT = 1;
function repoFromRemote(url) {
  const trimmed = url.trim();
  let path = null;
  const scp = /^[\w.-]+@[\w.-]+:(?!\/)(.+)$/.exec(trimmed);
  if (scp) path = scp[1];
  else {
    try {
      const parsed = new URL(trimmed);
      if (["https:", "http:", "ssh:", "git:"].includes(parsed.protocol)) path = parsed.pathname;
    } catch {
      return null;
    }
  }
  if (!path) return null;
  const parts = path.replace(/\.git\/?$/, "").split("/").filter(Boolean);
  if (parts.length < 2) return null;
  const [owner, repo] = parts.slice(-2);
  const valid = (s) => /^[A-Za-z0-9_.-]+$/.test(s) && s !== "." && s !== "..";
  return valid(owner) && valid(repo) ? { owner, repo } : null;
}
function localSnapshot(checkout) {
  const remote = checkout.remote ? repoFromRemote(checkout.remote) : null;
  const files = checkout.files.map((f) => f.replace(/\\/g, "/").replace(/^\.\//, "")).filter((f) => f && isRelevantPath(f) && checkout.size(f) !== null);
  const present = new Set(files);
  const manifests = /* @__PURE__ */ new Map();
  let sources = null;
  const read = (path) => {
    const limit = isManifest(path) ? MAX_MANIFEST_CHARS : isSchemaFile(path) ? MAX_SCHEMA_CHARS : sources?.has(path) ? MAX_SOURCE_CHARS : 0;
    if (!limit || !present.has(path)) return void 0;
    if (!manifests.has(path)) {
      const size = checkout.size(path);
      manifests.set(path, size !== null && size <= limit ? checkout.read(path) : void 0);
    }
    return manifests.get(path);
  };
  const snapshot = {
    name: remote?.repo ?? checkout.name,
    files,
    read,
    ...remote ? { owner: remote.owner } : {}
  };
  sources = new Set(sourcesToRead(snapshot));
  return snapshot;
}
function checkPayload(checkout) {
  const remote = checkout.remote ? repoFromRemote(checkout.remote) : null;
  const snapshot = localSnapshot(checkout);
  const { model, leads } = analyzeRepoWithLeads(snapshot);
  return {
    format: CHECK_FORMAT,
    repository: remote ? `${remote.owner}/${remote.repo}` : null,
    folder: checkout.name,
    ref: checkout.ref ?? null,
    commit: checkout.commit ?? null,
    dirty: checkout.dirty ?? false,
    model,
    leads,
    problems: rulesProblems(snapshot)
  };
}

// src/repo/skillCli.ts
var git = (cwd, args) => {
  try {
    return execFileSync("git", args, {
      cwd,
      encoding: "utf8",
      maxBuffer: 256 * 1024 * 1024,
      stdio: ["ignore", "pipe", "ignore"]
    });
  } catch {
    return null;
  }
};
function walk(root, dir = "", out = []) {
  for (const entry of readdirSync(join(root, dir), { withFileTypes: true })) {
    const path = dir ? `${dir}/${entry.name}` : entry.name;
    if (!isRelevantPath(path)) continue;
    if (entry.isDirectory()) walk(root, path, out);
    else if (entry.isFile()) out.push(path);
  }
  return out;
}
function main() {
  const arg = process.argv[2];
  if (arg === "--help" || arg === "-h") {
    process.stdout.write("Usage: node analyze.mjs [folder]\n");
    return;
  }
  const start = resolve(arg ?? ".");
  const top = git(start, ["rev-parse", "--show-toplevel"])?.trim();
  const root = top || start;
  const listed = top ? git(root, ["ls-files", "--cached", "--others", "--exclude-standard", "-z"]) : null;
  const files = listed !== null ? listed.split("\0").filter(Boolean) : walk(root);
  const size = (path) => {
    try {
      const s = statSync(join(root, path));
      return s.isFile() ? s.size : null;
    } catch {
      return null;
    }
  };
  const ref = top ? git(root, ["rev-parse", "--abbrev-ref", "HEAD"])?.trim() : null;
  const payload = checkPayload({
    name: basename(root),
    files,
    size,
    read: (path) => readFileSync(join(root, path), "utf8"),
    remote: top ? git(root, ["remote", "get-url", "origin"])?.trim() ?? null : null,
    ref: ref && ref !== "HEAD" ? ref : null,
    commit: top ? git(root, ["rev-parse", "--short", "HEAD"])?.trim() ?? null : null,
    dirty: top ? (git(root, ["status", "--porcelain"])?.trim() ?? "") !== "" : false
  });
  process.stdout.write(`${JSON.stringify(payload)}
`);
  const { components, resources } = payload.model;
  process.stderr.write(
    `${payload.repository ?? payload.folder}: ${components.length} components, ${resources.length} databases, topics and services, ${payload.leads.length} leads
`
  );
}
main();
