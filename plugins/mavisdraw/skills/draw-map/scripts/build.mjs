#!/usr/bin/env node
// MavisDraw draw-map: lays out a map written in MavisDraw Markdown as a .mavisdraw file.
// Generated from packages/compat/src/draw/drawCli.ts; do not edit by hand
// (pnpm --filter @mavisdraw/compat run build:skill).
import { createRequire as __createRequire } from 'node:module';
const require = __createRequire(import.meta.url);
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __commonJS = (cb, mod) => function __require() {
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

// ../../node_modules/.pnpm/@dagrejs+graphlib@2.2.4/node_modules/@dagrejs/graphlib/lib/graph.js
var require_graph = __commonJS({
  "../../node_modules/.pnpm/@dagrejs+graphlib@2.2.4/node_modules/@dagrejs/graphlib/lib/graph.js"(exports, module) {
    "use strict";
    var DEFAULT_EDGE_NAME = "\0";
    var GRAPH_NODE = "\0";
    var EDGE_KEY_DELIM = "";
    var Graph = class {
      _isDirected = true;
      _isMultigraph = false;
      _isCompound = false;
      // Label for the graph itself
      _label;
      // Defaults to be set when creating a new node
      _defaultNodeLabelFn = () => void 0;
      // Defaults to be set when creating a new edge
      _defaultEdgeLabelFn = () => void 0;
      // v -> label
      _nodes = {};
      // v -> edgeObj
      _in = {};
      // u -> v -> Number
      _preds = {};
      // v -> edgeObj
      _out = {};
      // v -> w -> Number
      _sucs = {};
      // e -> edgeObj
      _edgeObjs = {};
      // e -> label
      _edgeLabels = {};
      /* Number of nodes in the graph. Should only be changed by the implementation. */
      _nodeCount = 0;
      /* Number of edges in the graph. Should only be changed by the implementation. */
      _edgeCount = 0;
      _parent;
      _children;
      constructor(opts) {
        if (opts) {
          this._isDirected = Object.hasOwn(opts, "directed") ? opts.directed : true;
          this._isMultigraph = Object.hasOwn(opts, "multigraph") ? opts.multigraph : false;
          this._isCompound = Object.hasOwn(opts, "compound") ? opts.compound : false;
        }
        if (this._isCompound) {
          this._parent = {};
          this._children = {};
          this._children[GRAPH_NODE] = {};
        }
      }
      /* === Graph functions ========= */
      /**
       * Whether graph was created with 'directed' flag set to true or not.
       */
      isDirected() {
        return this._isDirected;
      }
      /**
       * Whether graph was created with 'multigraph' flag set to true or not.
       */
      isMultigraph() {
        return this._isMultigraph;
      }
      /**
       * Whether graph was created with 'compound' flag set to true or not.
       */
      isCompound() {
        return this._isCompound;
      }
      /**
       * Sets the label of the graph.
       */
      setGraph(label) {
        this._label = label;
        return this;
      }
      /**
       * Gets the graph label.
       */
      graph() {
        return this._label;
      }
      /* === Node functions ========== */
      /**
       * Sets the default node label. If newDefault is a function, it will be
       * invoked ach time when setting a label for a node. Otherwise, this label
       * will be assigned as default label in case if no label was specified while
       * setting a node.
       * Complexity: O(1).
       */
      setDefaultNodeLabel(newDefault) {
        this._defaultNodeLabelFn = newDefault;
        if (typeof newDefault !== "function") {
          this._defaultNodeLabelFn = () => newDefault;
        }
        return this;
      }
      /**
       * Gets the number of nodes in the graph.
       * Complexity: O(1).
       */
      nodeCount() {
        return this._nodeCount;
      }
      /**
       * Gets all nodes of the graph. Note, the in case of compound graph subnodes are
       * not included in list.
       * Complexity: O(1).
       */
      nodes() {
        return Object.keys(this._nodes);
      }
      /**
       * Gets list of nodes without in-edges.
       * Complexity: O(|V|).
       */
      sources() {
        var self = this;
        return this.nodes().filter((v) => Object.keys(self._in[v]).length === 0);
      }
      /**
       * Gets list of nodes without out-edges.
       * Complexity: O(|V|).
       */
      sinks() {
        var self = this;
        return this.nodes().filter((v) => Object.keys(self._out[v]).length === 0);
      }
      /**
       * Invokes setNode method for each node in names list.
       * Complexity: O(|names|).
       */
      setNodes(vs, value) {
        var args = arguments;
        var self = this;
        vs.forEach(function(v) {
          if (args.length > 1) {
            self.setNode(v, value);
          } else {
            self.setNode(v);
          }
        });
        return this;
      }
      /**
       * Creates or updates the value for the node v in the graph. If label is supplied
       * it is set as the value for the node. If label is not supplied and the node was
       * created by this call then the default node label will be assigned.
       * Complexity: O(1).
       */
      setNode(v, value) {
        if (Object.hasOwn(this._nodes, v)) {
          if (arguments.length > 1) {
            this._nodes[v] = value;
          }
          return this;
        }
        this._nodes[v] = arguments.length > 1 ? value : this._defaultNodeLabelFn(v);
        if (this._isCompound) {
          this._parent[v] = GRAPH_NODE;
          this._children[v] = {};
          this._children[GRAPH_NODE][v] = true;
        }
        this._in[v] = {};
        this._preds[v] = {};
        this._out[v] = {};
        this._sucs[v] = {};
        ++this._nodeCount;
        return this;
      }
      /**
       * Gets the label of node with specified name.
       * Complexity: O(|V|).
       */
      node(v) {
        return this._nodes[v];
      }
      /**
       * Detects whether graph has a node with specified name or not.
       */
      hasNode(v) {
        return Object.hasOwn(this._nodes, v);
      }
      /**
       * Remove the node with the name from the graph or do nothing if the node is not in
       * the graph. If the node was removed this function also removes any incident
       * edges.
       * Complexity: O(1).
       */
      removeNode(v) {
        var self = this;
        if (Object.hasOwn(this._nodes, v)) {
          var removeEdge = (e) => self.removeEdge(self._edgeObjs[e]);
          delete this._nodes[v];
          if (this._isCompound) {
            this._removeFromParentsChildList(v);
            delete this._parent[v];
            this.children(v).forEach(function(child) {
              self.setParent(child);
            });
            delete this._children[v];
          }
          Object.keys(this._in[v]).forEach(removeEdge);
          delete this._in[v];
          delete this._preds[v];
          Object.keys(this._out[v]).forEach(removeEdge);
          delete this._out[v];
          delete this._sucs[v];
          --this._nodeCount;
        }
        return this;
      }
      /**
       * Sets node p as a parent for node v if it is defined, or removes the
       * parent for v if p is undefined. Method throws an exception in case of
       * invoking it in context of noncompound graph.
       * Average-case complexity: O(1).
       */
      setParent(v, parent) {
        if (!this._isCompound) {
          throw new Error("Cannot set parent in a non-compound graph");
        }
        if (parent === void 0) {
          parent = GRAPH_NODE;
        } else {
          parent += "";
          for (var ancestor = parent; ancestor !== void 0; ancestor = this.parent(ancestor)) {
            if (ancestor === v) {
              throw new Error("Setting " + parent + " as parent of " + v + " would create a cycle");
            }
          }
          this.setNode(parent);
        }
        this.setNode(v);
        this._removeFromParentsChildList(v);
        this._parent[v] = parent;
        this._children[parent][v] = true;
        return this;
      }
      _removeFromParentsChildList(v) {
        delete this._children[this._parent[v]][v];
      }
      /**
       * Gets parent node for node v.
       * Complexity: O(1).
       */
      parent(v) {
        if (this._isCompound) {
          var parent = this._parent[v];
          if (parent !== GRAPH_NODE) {
            return parent;
          }
        }
      }
      /**
       * Gets list of direct children of node v.
       * Complexity: O(1).
       */
      children(v = GRAPH_NODE) {
        if (this._isCompound) {
          var children = this._children[v];
          if (children) {
            return Object.keys(children);
          }
        } else if (v === GRAPH_NODE) {
          return this.nodes();
        } else if (this.hasNode(v)) {
          return [];
        }
      }
      /**
       * Return all nodes that are predecessors of the specified node or undefined if node v is not in
       * the graph. Behavior is undefined for undirected graphs - use neighbors instead.
       * Complexity: O(|V|).
       */
      predecessors(v) {
        var predsV = this._preds[v];
        if (predsV) {
          return Object.keys(predsV);
        }
      }
      /**
       * Return all nodes that are successors of the specified node or undefined if node v is not in
       * the graph. Behavior is undefined for undirected graphs - use neighbors instead.
       * Complexity: O(|V|).
       */
      successors(v) {
        var sucsV = this._sucs[v];
        if (sucsV) {
          return Object.keys(sucsV);
        }
      }
      /**
       * Return all nodes that are predecessors or successors of the specified node or undefined if
       * node v is not in the graph.
       * Complexity: O(|V|).
       */
      neighbors(v) {
        var preds = this.predecessors(v);
        if (preds) {
          const union = new Set(preds);
          for (var succ of this.successors(v)) {
            union.add(succ);
          }
          return Array.from(union.values());
        }
      }
      isLeaf(v) {
        var neighbors;
        if (this.isDirected()) {
          neighbors = this.successors(v);
        } else {
          neighbors = this.neighbors(v);
        }
        return neighbors.length === 0;
      }
      /**
       * Creates new graph with nodes filtered via filter. Edges incident to rejected node
       * are also removed. In case of compound graph, if parent is rejected by filter,
       * than all its children are rejected too.
       * Average-case complexity: O(|E|+|V|).
       */
      filterNodes(filter) {
        var copy = new this.constructor({
          directed: this._isDirected,
          multigraph: this._isMultigraph,
          compound: this._isCompound
        });
        copy.setGraph(this.graph());
        var self = this;
        Object.entries(this._nodes).forEach(function([v, value]) {
          if (filter(v)) {
            copy.setNode(v, value);
          }
        });
        Object.values(this._edgeObjs).forEach(function(e) {
          if (copy.hasNode(e.v) && copy.hasNode(e.w)) {
            copy.setEdge(e, self.edge(e));
          }
        });
        var parents = {};
        function findParent(v) {
          var parent = self.parent(v);
          if (parent === void 0 || copy.hasNode(parent)) {
            parents[v] = parent;
            return parent;
          } else if (parent in parents) {
            return parents[parent];
          } else {
            return findParent(parent);
          }
        }
        if (this._isCompound) {
          copy.nodes().forEach((v) => copy.setParent(v, findParent(v)));
        }
        return copy;
      }
      /* === Edge functions ========== */
      /**
       * Sets the default edge label or factory function. This label will be
       * assigned as default label in case if no label was specified while setting
       * an edge or this function will be invoked each time when setting an edge
       * with no label specified and returned value * will be used as a label for edge.
       * Complexity: O(1).
       */
      setDefaultEdgeLabel(newDefault) {
        this._defaultEdgeLabelFn = newDefault;
        if (typeof newDefault !== "function") {
          this._defaultEdgeLabelFn = () => newDefault;
        }
        return this;
      }
      /**
       * Gets the number of edges in the graph.
       * Complexity: O(1).
       */
      edgeCount() {
        return this._edgeCount;
      }
      /**
       * Gets edges of the graph. In case of compound graph subgraphs are not considered.
       * Complexity: O(|E|).
       */
      edges() {
        return Object.values(this._edgeObjs);
      }
      /**
       * Establish an edges path over the nodes in nodes list. If some edge is already
       * exists, it will update its label, otherwise it will create an edge between pair
       * of nodes with label provided or default label if no label provided.
       * Complexity: O(|nodes|).
       */
      setPath(vs, value) {
        var self = this;
        var args = arguments;
        vs.reduce(function(v, w) {
          if (args.length > 1) {
            self.setEdge(v, w, value);
          } else {
            self.setEdge(v, w);
          }
          return w;
        });
        return this;
      }
      /**
       * Creates or updates the label for the edge (v, w) with the optionally supplied
       * name. If label is supplied it is set as the value for the edge. If label is not
       * supplied and the edge was created by this call then the default edge label will
       * be assigned. The name parameter is only useful with multigraphs.
       */
      setEdge() {
        var v, w, name, value;
        var valueSpecified = false;
        var arg0 = arguments[0];
        if (typeof arg0 === "object" && arg0 !== null && "v" in arg0) {
          v = arg0.v;
          w = arg0.w;
          name = arg0.name;
          if (arguments.length === 2) {
            value = arguments[1];
            valueSpecified = true;
          }
        } else {
          v = arg0;
          w = arguments[1];
          name = arguments[3];
          if (arguments.length > 2) {
            value = arguments[2];
            valueSpecified = true;
          }
        }
        v = "" + v;
        w = "" + w;
        if (name !== void 0) {
          name = "" + name;
        }
        var e = edgeArgsToId(this._isDirected, v, w, name);
        if (Object.hasOwn(this._edgeLabels, e)) {
          if (valueSpecified) {
            this._edgeLabels[e] = value;
          }
          return this;
        }
        if (name !== void 0 && !this._isMultigraph) {
          throw new Error("Cannot set a named edge when isMultigraph = false");
        }
        this.setNode(v);
        this.setNode(w);
        this._edgeLabels[e] = valueSpecified ? value : this._defaultEdgeLabelFn(v, w, name);
        var edgeObj = edgeArgsToObj(this._isDirected, v, w, name);
        v = edgeObj.v;
        w = edgeObj.w;
        Object.freeze(edgeObj);
        this._edgeObjs[e] = edgeObj;
        incrementOrInitEntry(this._preds[w], v);
        incrementOrInitEntry(this._sucs[v], w);
        this._in[w][e] = edgeObj;
        this._out[v][e] = edgeObj;
        this._edgeCount++;
        return this;
      }
      /**
       * Gets the label for the specified edge.
       * Complexity: O(1).
       */
      edge(v, w, name) {
        var e = arguments.length === 1 ? edgeObjToId(this._isDirected, arguments[0]) : edgeArgsToId(this._isDirected, v, w, name);
        return this._edgeLabels[e];
      }
      /**
       * Gets the label for the specified edge and converts it to an object.
       * Complexity: O(1)
       */
      edgeAsObj() {
        const edge = this.edge(...arguments);
        if (typeof edge !== "object") {
          return { label: edge };
        }
        return edge;
      }
      /**
       * Detects whether the graph contains specified edge or not. No subgraphs are considered.
       * Complexity: O(1).
       */
      hasEdge(v, w, name) {
        var e = arguments.length === 1 ? edgeObjToId(this._isDirected, arguments[0]) : edgeArgsToId(this._isDirected, v, w, name);
        return Object.hasOwn(this._edgeLabels, e);
      }
      /**
       * Removes the specified edge from the graph. No subgraphs are considered.
       * Complexity: O(1).
       */
      removeEdge(v, w, name) {
        var e = arguments.length === 1 ? edgeObjToId(this._isDirected, arguments[0]) : edgeArgsToId(this._isDirected, v, w, name);
        var edge = this._edgeObjs[e];
        if (edge) {
          v = edge.v;
          w = edge.w;
          delete this._edgeLabels[e];
          delete this._edgeObjs[e];
          decrementOrRemoveEntry(this._preds[w], v);
          decrementOrRemoveEntry(this._sucs[v], w);
          delete this._in[w][e];
          delete this._out[v][e];
          this._edgeCount--;
        }
        return this;
      }
      /**
       * Return all edges that point to the node v. Optionally filters those edges down to just those
       * coming from node u. Behavior is undefined for undirected graphs - use nodeEdges instead.
       * Complexity: O(|E|).
       */
      inEdges(v, u) {
        var inV = this._in[v];
        if (inV) {
          var edges = Object.values(inV);
          if (!u) {
            return edges;
          }
          return edges.filter((edge) => edge.v === u);
        }
      }
      /**
       * Return all edges that are pointed at by node v. Optionally filters those edges down to just
       * those point to w. Behavior is undefined for undirected graphs - use nodeEdges instead.
       * Complexity: O(|E|).
       */
      outEdges(v, w) {
        var outV = this._out[v];
        if (outV) {
          var edges = Object.values(outV);
          if (!w) {
            return edges;
          }
          return edges.filter((edge) => edge.w === w);
        }
      }
      /**
       * Returns all edges to or from node v regardless of direction. Optionally filters those edges
       * down to just those between nodes v and w regardless of direction.
       * Complexity: O(|E|).
       */
      nodeEdges(v, w) {
        var inEdges = this.inEdges(v, w);
        if (inEdges) {
          return inEdges.concat(this.outEdges(v, w));
        }
      }
    };
    function incrementOrInitEntry(map, k) {
      if (map[k]) {
        map[k]++;
      } else {
        map[k] = 1;
      }
    }
    function decrementOrRemoveEntry(map, k) {
      if (!--map[k]) {
        delete map[k];
      }
    }
    function edgeArgsToId(isDirected, v_, w_, name) {
      var v = "" + v_;
      var w = "" + w_;
      if (!isDirected && v > w) {
        var tmp = v;
        v = w;
        w = tmp;
      }
      return v + EDGE_KEY_DELIM + w + EDGE_KEY_DELIM + (name === void 0 ? DEFAULT_EDGE_NAME : name);
    }
    function edgeArgsToObj(isDirected, v_, w_, name) {
      var v = "" + v_;
      var w = "" + w_;
      if (!isDirected && v > w) {
        var tmp = v;
        v = w;
        w = tmp;
      }
      var edgeObj = { v, w };
      if (name) {
        edgeObj.name = name;
      }
      return edgeObj;
    }
    function edgeObjToId(isDirected, edgeObj) {
      return edgeArgsToId(isDirected, edgeObj.v, edgeObj.w, edgeObj.name);
    }
    module.exports = Graph;
  }
});

// ../../node_modules/.pnpm/@dagrejs+graphlib@2.2.4/node_modules/@dagrejs/graphlib/lib/version.js
var require_version = __commonJS({
  "../../node_modules/.pnpm/@dagrejs+graphlib@2.2.4/node_modules/@dagrejs/graphlib/lib/version.js"(exports, module) {
    module.exports = "2.2.4";
  }
});

// ../../node_modules/.pnpm/@dagrejs+graphlib@2.2.4/node_modules/@dagrejs/graphlib/lib/index.js
var require_lib = __commonJS({
  "../../node_modules/.pnpm/@dagrejs+graphlib@2.2.4/node_modules/@dagrejs/graphlib/lib/index.js"(exports, module) {
    module.exports = {
      Graph: require_graph(),
      version: require_version()
    };
  }
});

// ../../node_modules/.pnpm/@dagrejs+graphlib@2.2.4/node_modules/@dagrejs/graphlib/lib/json.js
var require_json = __commonJS({
  "../../node_modules/.pnpm/@dagrejs+graphlib@2.2.4/node_modules/@dagrejs/graphlib/lib/json.js"(exports, module) {
    var Graph = require_graph();
    module.exports = {
      write,
      read
    };
    function write(g) {
      var json = {
        options: {
          directed: g.isDirected(),
          multigraph: g.isMultigraph(),
          compound: g.isCompound()
        },
        nodes: writeNodes(g),
        edges: writeEdges(g)
      };
      if (g.graph() !== void 0) {
        json.value = structuredClone(g.graph());
      }
      return json;
    }
    function writeNodes(g) {
      return g.nodes().map(function(v) {
        var nodeValue = g.node(v);
        var parent = g.parent(v);
        var node = { v };
        if (nodeValue !== void 0) {
          node.value = nodeValue;
        }
        if (parent !== void 0) {
          node.parent = parent;
        }
        return node;
      });
    }
    function writeEdges(g) {
      return g.edges().map(function(e) {
        var edgeValue = g.edge(e);
        var edge = { v: e.v, w: e.w };
        if (e.name !== void 0) {
          edge.name = e.name;
        }
        if (edgeValue !== void 0) {
          edge.value = edgeValue;
        }
        return edge;
      });
    }
    function read(json) {
      var g = new Graph(json.options).setGraph(json.value);
      json.nodes.forEach(function(entry) {
        g.setNode(entry.v, entry.value);
        if (entry.parent) {
          g.setParent(entry.v, entry.parent);
        }
      });
      json.edges.forEach(function(entry) {
        g.setEdge({ v: entry.v, w: entry.w, name: entry.name }, entry.value);
      });
      return g;
    }
  }
});

// ../../node_modules/.pnpm/@dagrejs+graphlib@2.2.4/node_modules/@dagrejs/graphlib/lib/alg/components.js
var require_components = __commonJS({
  "../../node_modules/.pnpm/@dagrejs+graphlib@2.2.4/node_modules/@dagrejs/graphlib/lib/alg/components.js"(exports, module) {
    module.exports = components;
    function components(g) {
      var visited = {};
      var cmpts = [];
      var cmpt;
      function dfs(v) {
        if (Object.hasOwn(visited, v)) return;
        visited[v] = true;
        cmpt.push(v);
        g.successors(v).forEach(dfs);
        g.predecessors(v).forEach(dfs);
      }
      g.nodes().forEach(function(v) {
        cmpt = [];
        dfs(v);
        if (cmpt.length) {
          cmpts.push(cmpt);
        }
      });
      return cmpts;
    }
  }
});

// ../../node_modules/.pnpm/@dagrejs+graphlib@2.2.4/node_modules/@dagrejs/graphlib/lib/data/priority-queue.js
var require_priority_queue = __commonJS({
  "../../node_modules/.pnpm/@dagrejs+graphlib@2.2.4/node_modules/@dagrejs/graphlib/lib/data/priority-queue.js"(exports, module) {
    var PriorityQueue = class {
      _arr = [];
      _keyIndices = {};
      /**
       * Returns the number of elements in the queue. Takes `O(1)` time.
       */
      size() {
        return this._arr.length;
      }
      /**
       * Returns the keys that are in the queue. Takes `O(n)` time.
       */
      keys() {
        return this._arr.map(function(x) {
          return x.key;
        });
      }
      /**
       * Returns `true` if **key** is in the queue and `false` if not.
       */
      has(key) {
        return Object.hasOwn(this._keyIndices, key);
      }
      /**
       * Returns the priority for **key**. If **key** is not present in the queue
       * then this function returns `undefined`. Takes `O(1)` time.
       *
       * @param {Object} key
       */
      priority(key) {
        var index = this._keyIndices[key];
        if (index !== void 0) {
          return this._arr[index].priority;
        }
      }
      /**
       * Returns the key for the minimum element in this queue. If the queue is
       * empty this function throws an Error. Takes `O(1)` time.
       */
      min() {
        if (this.size() === 0) {
          throw new Error("Queue underflow");
        }
        return this._arr[0].key;
      }
      /**
       * Inserts a new key into the priority queue. If the key already exists in
       * the queue this function returns `false`; otherwise it will return `true`.
       * Takes `O(n)` time.
       *
       * @param {Object} key the key to add
       * @param {Number} priority the initial priority for the key
       */
      add(key, priority) {
        var keyIndices = this._keyIndices;
        key = String(key);
        if (!Object.hasOwn(keyIndices, key)) {
          var arr = this._arr;
          var index = arr.length;
          keyIndices[key] = index;
          arr.push({ key, priority });
          this._decrease(index);
          return true;
        }
        return false;
      }
      /**
       * Removes and returns the smallest key in the queue. Takes `O(log n)` time.
       */
      removeMin() {
        this._swap(0, this._arr.length - 1);
        var min = this._arr.pop();
        delete this._keyIndices[min.key];
        this._heapify(0);
        return min.key;
      }
      /**
       * Decreases the priority for **key** to **priority**. If the new priority is
       * greater than the previous priority, this function will throw an Error.
       *
       * @param {Object} key the key for which to raise priority
       * @param {Number} priority the new priority for the key
       */
      decrease(key, priority) {
        var index = this._keyIndices[key];
        if (priority > this._arr[index].priority) {
          throw new Error("New priority is greater than current priority. Key: " + key + " Old: " + this._arr[index].priority + " New: " + priority);
        }
        this._arr[index].priority = priority;
        this._decrease(index);
      }
      _heapify(i) {
        var arr = this._arr;
        var l = 2 * i;
        var r = l + 1;
        var largest = i;
        if (l < arr.length) {
          largest = arr[l].priority < arr[largest].priority ? l : largest;
          if (r < arr.length) {
            largest = arr[r].priority < arr[largest].priority ? r : largest;
          }
          if (largest !== i) {
            this._swap(i, largest);
            this._heapify(largest);
          }
        }
      }
      _decrease(index) {
        var arr = this._arr;
        var priority = arr[index].priority;
        var parent;
        while (index !== 0) {
          parent = index >> 1;
          if (arr[parent].priority < priority) {
            break;
          }
          this._swap(index, parent);
          index = parent;
        }
      }
      _swap(i, j) {
        var arr = this._arr;
        var keyIndices = this._keyIndices;
        var origArrI = arr[i];
        var origArrJ = arr[j];
        arr[i] = origArrJ;
        arr[j] = origArrI;
        keyIndices[origArrJ.key] = i;
        keyIndices[origArrI.key] = j;
      }
    };
    module.exports = PriorityQueue;
  }
});

// ../../node_modules/.pnpm/@dagrejs+graphlib@2.2.4/node_modules/@dagrejs/graphlib/lib/alg/dijkstra.js
var require_dijkstra = __commonJS({
  "../../node_modules/.pnpm/@dagrejs+graphlib@2.2.4/node_modules/@dagrejs/graphlib/lib/alg/dijkstra.js"(exports, module) {
    var PriorityQueue = require_priority_queue();
    module.exports = dijkstra;
    var DEFAULT_WEIGHT_FUNC = () => 1;
    function dijkstra(g, source, weightFn, edgeFn) {
      return runDijkstra(
        g,
        String(source),
        weightFn || DEFAULT_WEIGHT_FUNC,
        edgeFn || function(v) {
          return g.outEdges(v);
        }
      );
    }
    function runDijkstra(g, source, weightFn, edgeFn) {
      var results = {};
      var pq = new PriorityQueue();
      var v, vEntry;
      var updateNeighbors = function(edge) {
        var w = edge.v !== v ? edge.v : edge.w;
        var wEntry = results[w];
        var weight = weightFn(edge);
        var distance = vEntry.distance + weight;
        if (weight < 0) {
          throw new Error("dijkstra does not allow negative edge weights. Bad edge: " + edge + " Weight: " + weight);
        }
        if (distance < wEntry.distance) {
          wEntry.distance = distance;
          wEntry.predecessor = v;
          pq.decrease(w, distance);
        }
      };
      g.nodes().forEach(function(v2) {
        var distance = v2 === source ? 0 : Number.POSITIVE_INFINITY;
        results[v2] = { distance };
        pq.add(v2, distance);
      });
      while (pq.size() > 0) {
        v = pq.removeMin();
        vEntry = results[v];
        if (vEntry.distance === Number.POSITIVE_INFINITY) {
          break;
        }
        edgeFn(v).forEach(updateNeighbors);
      }
      return results;
    }
  }
});

// ../../node_modules/.pnpm/@dagrejs+graphlib@2.2.4/node_modules/@dagrejs/graphlib/lib/alg/dijkstra-all.js
var require_dijkstra_all = __commonJS({
  "../../node_modules/.pnpm/@dagrejs+graphlib@2.2.4/node_modules/@dagrejs/graphlib/lib/alg/dijkstra-all.js"(exports, module) {
    var dijkstra = require_dijkstra();
    module.exports = dijkstraAll;
    function dijkstraAll(g, weightFunc, edgeFunc) {
      return g.nodes().reduce(function(acc, v) {
        acc[v] = dijkstra(g, v, weightFunc, edgeFunc);
        return acc;
      }, {});
    }
  }
});

// ../../node_modules/.pnpm/@dagrejs+graphlib@2.2.4/node_modules/@dagrejs/graphlib/lib/alg/tarjan.js
var require_tarjan = __commonJS({
  "../../node_modules/.pnpm/@dagrejs+graphlib@2.2.4/node_modules/@dagrejs/graphlib/lib/alg/tarjan.js"(exports, module) {
    module.exports = tarjan;
    function tarjan(g) {
      var index = 0;
      var stack = [];
      var visited = {};
      var results = [];
      function dfs(v) {
        var entry = visited[v] = {
          onStack: true,
          lowlink: index,
          index: index++
        };
        stack.push(v);
        g.successors(v).forEach(function(w2) {
          if (!Object.hasOwn(visited, w2)) {
            dfs(w2);
            entry.lowlink = Math.min(entry.lowlink, visited[w2].lowlink);
          } else if (visited[w2].onStack) {
            entry.lowlink = Math.min(entry.lowlink, visited[w2].index);
          }
        });
        if (entry.lowlink === entry.index) {
          var cmpt = [];
          var w;
          do {
            w = stack.pop();
            visited[w].onStack = false;
            cmpt.push(w);
          } while (v !== w);
          results.push(cmpt);
        }
      }
      g.nodes().forEach(function(v) {
        if (!Object.hasOwn(visited, v)) {
          dfs(v);
        }
      });
      return results;
    }
  }
});

// ../../node_modules/.pnpm/@dagrejs+graphlib@2.2.4/node_modules/@dagrejs/graphlib/lib/alg/find-cycles.js
var require_find_cycles = __commonJS({
  "../../node_modules/.pnpm/@dagrejs+graphlib@2.2.4/node_modules/@dagrejs/graphlib/lib/alg/find-cycles.js"(exports, module) {
    var tarjan = require_tarjan();
    module.exports = findCycles;
    function findCycles(g) {
      return tarjan(g).filter(function(cmpt) {
        return cmpt.length > 1 || cmpt.length === 1 && g.hasEdge(cmpt[0], cmpt[0]);
      });
    }
  }
});

// ../../node_modules/.pnpm/@dagrejs+graphlib@2.2.4/node_modules/@dagrejs/graphlib/lib/alg/floyd-warshall.js
var require_floyd_warshall = __commonJS({
  "../../node_modules/.pnpm/@dagrejs+graphlib@2.2.4/node_modules/@dagrejs/graphlib/lib/alg/floyd-warshall.js"(exports, module) {
    module.exports = floydWarshall;
    var DEFAULT_WEIGHT_FUNC = () => 1;
    function floydWarshall(g, weightFn, edgeFn) {
      return runFloydWarshall(
        g,
        weightFn || DEFAULT_WEIGHT_FUNC,
        edgeFn || function(v) {
          return g.outEdges(v);
        }
      );
    }
    function runFloydWarshall(g, weightFn, edgeFn) {
      var results = {};
      var nodes = g.nodes();
      nodes.forEach(function(v) {
        results[v] = {};
        results[v][v] = { distance: 0 };
        nodes.forEach(function(w) {
          if (v !== w) {
            results[v][w] = { distance: Number.POSITIVE_INFINITY };
          }
        });
        edgeFn(v).forEach(function(edge) {
          var w = edge.v === v ? edge.w : edge.v;
          var d = weightFn(edge);
          results[v][w] = { distance: d, predecessor: v };
        });
      });
      nodes.forEach(function(k) {
        var rowK = results[k];
        nodes.forEach(function(i) {
          var rowI = results[i];
          nodes.forEach(function(j) {
            var ik = rowI[k];
            var kj = rowK[j];
            var ij = rowI[j];
            var altDistance = ik.distance + kj.distance;
            if (altDistance < ij.distance) {
              ij.distance = altDistance;
              ij.predecessor = kj.predecessor;
            }
          });
        });
      });
      return results;
    }
  }
});

// ../../node_modules/.pnpm/@dagrejs+graphlib@2.2.4/node_modules/@dagrejs/graphlib/lib/alg/topsort.js
var require_topsort = __commonJS({
  "../../node_modules/.pnpm/@dagrejs+graphlib@2.2.4/node_modules/@dagrejs/graphlib/lib/alg/topsort.js"(exports, module) {
    function topsort(g) {
      var visited = {};
      var stack = {};
      var results = [];
      function visit(node) {
        if (Object.hasOwn(stack, node)) {
          throw new CycleException();
        }
        if (!Object.hasOwn(visited, node)) {
          stack[node] = true;
          visited[node] = true;
          g.predecessors(node).forEach(visit);
          delete stack[node];
          results.push(node);
        }
      }
      g.sinks().forEach(visit);
      if (Object.keys(visited).length !== g.nodeCount()) {
        throw new CycleException();
      }
      return results;
    }
    var CycleException = class extends Error {
      constructor() {
        super(...arguments);
      }
    };
    module.exports = topsort;
    topsort.CycleException = CycleException;
  }
});

// ../../node_modules/.pnpm/@dagrejs+graphlib@2.2.4/node_modules/@dagrejs/graphlib/lib/alg/is-acyclic.js
var require_is_acyclic = __commonJS({
  "../../node_modules/.pnpm/@dagrejs+graphlib@2.2.4/node_modules/@dagrejs/graphlib/lib/alg/is-acyclic.js"(exports, module) {
    var topsort = require_topsort();
    module.exports = isAcyclic;
    function isAcyclic(g) {
      try {
        topsort(g);
      } catch (e) {
        if (e instanceof topsort.CycleException) {
          return false;
        }
        throw e;
      }
      return true;
    }
  }
});

// ../../node_modules/.pnpm/@dagrejs+graphlib@2.2.4/node_modules/@dagrejs/graphlib/lib/alg/dfs.js
var require_dfs = __commonJS({
  "../../node_modules/.pnpm/@dagrejs+graphlib@2.2.4/node_modules/@dagrejs/graphlib/lib/alg/dfs.js"(exports, module) {
    module.exports = dfs;
    function dfs(g, vs, order2) {
      if (!Array.isArray(vs)) {
        vs = [vs];
      }
      var navigation = g.isDirected() ? (v) => g.successors(v) : (v) => g.neighbors(v);
      var orderFunc = order2 === "post" ? postOrderDfs : preOrderDfs;
      var acc = [];
      var visited = {};
      vs.forEach((v) => {
        if (!g.hasNode(v)) {
          throw new Error("Graph does not have node: " + v);
        }
        orderFunc(v, navigation, visited, acc);
      });
      return acc;
    }
    function postOrderDfs(v, navigation, visited, acc) {
      var stack = [[v, false]];
      while (stack.length > 0) {
        var curr = stack.pop();
        if (curr[1]) {
          acc.push(curr[0]);
        } else {
          if (!Object.hasOwn(visited, curr[0])) {
            visited[curr[0]] = true;
            stack.push([curr[0], true]);
            forEachRight(navigation(curr[0]), (w) => stack.push([w, false]));
          }
        }
      }
    }
    function preOrderDfs(v, navigation, visited, acc) {
      var stack = [v];
      while (stack.length > 0) {
        var curr = stack.pop();
        if (!Object.hasOwn(visited, curr)) {
          visited[curr] = true;
          acc.push(curr);
          forEachRight(navigation(curr), (w) => stack.push(w));
        }
      }
    }
    function forEachRight(array, iteratee) {
      var length = array.length;
      while (length--) {
        iteratee(array[length], length, array);
      }
      return array;
    }
  }
});

// ../../node_modules/.pnpm/@dagrejs+graphlib@2.2.4/node_modules/@dagrejs/graphlib/lib/alg/postorder.js
var require_postorder = __commonJS({
  "../../node_modules/.pnpm/@dagrejs+graphlib@2.2.4/node_modules/@dagrejs/graphlib/lib/alg/postorder.js"(exports, module) {
    var dfs = require_dfs();
    module.exports = postorder;
    function postorder(g, vs) {
      return dfs(g, vs, "post");
    }
  }
});

// ../../node_modules/.pnpm/@dagrejs+graphlib@2.2.4/node_modules/@dagrejs/graphlib/lib/alg/preorder.js
var require_preorder = __commonJS({
  "../../node_modules/.pnpm/@dagrejs+graphlib@2.2.4/node_modules/@dagrejs/graphlib/lib/alg/preorder.js"(exports, module) {
    var dfs = require_dfs();
    module.exports = preorder;
    function preorder(g, vs) {
      return dfs(g, vs, "pre");
    }
  }
});

// ../../node_modules/.pnpm/@dagrejs+graphlib@2.2.4/node_modules/@dagrejs/graphlib/lib/alg/prim.js
var require_prim = __commonJS({
  "../../node_modules/.pnpm/@dagrejs+graphlib@2.2.4/node_modules/@dagrejs/graphlib/lib/alg/prim.js"(exports, module) {
    var Graph = require_graph();
    var PriorityQueue = require_priority_queue();
    module.exports = prim;
    function prim(g, weightFunc) {
      var result = new Graph();
      var parents = {};
      var pq = new PriorityQueue();
      var v;
      function updateNeighbors(edge) {
        var w = edge.v === v ? edge.w : edge.v;
        var pri = pq.priority(w);
        if (pri !== void 0) {
          var edgeWeight = weightFunc(edge);
          if (edgeWeight < pri) {
            parents[w] = v;
            pq.decrease(w, edgeWeight);
          }
        }
      }
      if (g.nodeCount() === 0) {
        return result;
      }
      g.nodes().forEach(function(v2) {
        pq.add(v2, Number.POSITIVE_INFINITY);
        result.setNode(v2);
      });
      pq.decrease(g.nodes()[0], 0);
      var init = false;
      while (pq.size() > 0) {
        v = pq.removeMin();
        if (Object.hasOwn(parents, v)) {
          result.setEdge(v, parents[v]);
        } else if (init) {
          throw new Error("Input graph is not connected: " + g);
        } else {
          init = true;
        }
        g.nodeEdges(v).forEach(updateNeighbors);
      }
      return result;
    }
  }
});

// ../../node_modules/.pnpm/@dagrejs+graphlib@2.2.4/node_modules/@dagrejs/graphlib/lib/alg/index.js
var require_alg = __commonJS({
  "../../node_modules/.pnpm/@dagrejs+graphlib@2.2.4/node_modules/@dagrejs/graphlib/lib/alg/index.js"(exports, module) {
    module.exports = {
      components: require_components(),
      dijkstra: require_dijkstra(),
      dijkstraAll: require_dijkstra_all(),
      findCycles: require_find_cycles(),
      floydWarshall: require_floyd_warshall(),
      isAcyclic: require_is_acyclic(),
      postorder: require_postorder(),
      preorder: require_preorder(),
      prim: require_prim(),
      tarjan: require_tarjan(),
      topsort: require_topsort()
    };
  }
});

// ../../node_modules/.pnpm/@dagrejs+graphlib@2.2.4/node_modules/@dagrejs/graphlib/index.js
var require_graphlib = __commonJS({
  "../../node_modules/.pnpm/@dagrejs+graphlib@2.2.4/node_modules/@dagrejs/graphlib/index.js"(exports, module) {
    var lib = require_lib();
    module.exports = {
      Graph: lib.Graph,
      json: require_json(),
      alg: require_alg(),
      version: lib.version
    };
  }
});

// ../../node_modules/.pnpm/@dagrejs+dagre@1.1.8/node_modules/@dagrejs/dagre/lib/data/list.js
var require_list = __commonJS({
  "../../node_modules/.pnpm/@dagrejs+dagre@1.1.8/node_modules/@dagrejs/dagre/lib/data/list.js"(exports, module) {
    var List = class {
      constructor() {
        let sentinel = {};
        sentinel._next = sentinel._prev = sentinel;
        this._sentinel = sentinel;
      }
      dequeue() {
        let sentinel = this._sentinel;
        let entry = sentinel._prev;
        if (entry !== sentinel) {
          unlink(entry);
          return entry;
        }
      }
      enqueue(entry) {
        let sentinel = this._sentinel;
        if (entry._prev && entry._next) {
          unlink(entry);
        }
        entry._next = sentinel._next;
        sentinel._next._prev = entry;
        sentinel._next = entry;
        entry._prev = sentinel;
      }
      toString() {
        let strs = [];
        let sentinel = this._sentinel;
        let curr = sentinel._prev;
        while (curr !== sentinel) {
          strs.push(JSON.stringify(curr, filterOutLinks));
          curr = curr._prev;
        }
        return "[" + strs.join(", ") + "]";
      }
    };
    function unlink(entry) {
      entry._prev._next = entry._next;
      entry._next._prev = entry._prev;
      delete entry._next;
      delete entry._prev;
    }
    function filterOutLinks(k, v) {
      if (k !== "_next" && k !== "_prev") {
        return v;
      }
    }
    module.exports = List;
  }
});

// ../../node_modules/.pnpm/@dagrejs+dagre@1.1.8/node_modules/@dagrejs/dagre/lib/greedy-fas.js
var require_greedy_fas = __commonJS({
  "../../node_modules/.pnpm/@dagrejs+dagre@1.1.8/node_modules/@dagrejs/dagre/lib/greedy-fas.js"(exports, module) {
    var Graph = require_graphlib().Graph;
    var List = require_list();
    module.exports = greedyFAS;
    var DEFAULT_WEIGHT_FN = () => 1;
    function greedyFAS(g, weightFn) {
      if (g.nodeCount() <= 1) {
        return [];
      }
      let state = buildState(g, weightFn || DEFAULT_WEIGHT_FN);
      let results = doGreedyFAS(state.graph, state.buckets, state.zeroIdx);
      return results.flatMap((e) => g.outEdges(e.v, e.w));
    }
    function doGreedyFAS(g, buckets, zeroIdx) {
      let results = [];
      let sources = buckets[buckets.length - 1];
      let sinks = buckets[0];
      let entry;
      while (g.nodeCount()) {
        while (entry = sinks.dequeue()) {
          removeNode(g, buckets, zeroIdx, entry);
        }
        while (entry = sources.dequeue()) {
          removeNode(g, buckets, zeroIdx, entry);
        }
        if (g.nodeCount()) {
          for (let i = buckets.length - 2; i > 0; --i) {
            entry = buckets[i].dequeue();
            if (entry) {
              results = results.concat(removeNode(g, buckets, zeroIdx, entry, true));
              break;
            }
          }
        }
      }
      return results;
    }
    function removeNode(g, buckets, zeroIdx, entry, collectPredecessors) {
      let results = collectPredecessors ? [] : void 0;
      g.inEdges(entry.v).forEach((edge) => {
        let weight = g.edge(edge);
        let uEntry = g.node(edge.v);
        if (collectPredecessors) {
          results.push({ v: edge.v, w: edge.w });
        }
        uEntry.out -= weight;
        assignBucket(buckets, zeroIdx, uEntry);
      });
      g.outEdges(entry.v).forEach((edge) => {
        let weight = g.edge(edge);
        let w = edge.w;
        let wEntry = g.node(w);
        wEntry["in"] -= weight;
        assignBucket(buckets, zeroIdx, wEntry);
      });
      g.removeNode(entry.v);
      return results;
    }
    function buildState(g, weightFn) {
      let fasGraph = new Graph();
      let maxIn = 0;
      let maxOut = 0;
      g.nodes().forEach((v) => {
        fasGraph.setNode(v, { v, "in": 0, out: 0 });
      });
      g.edges().forEach((e) => {
        let prevWeight = fasGraph.edge(e.v, e.w) || 0;
        let weight = weightFn(e);
        let edgeWeight = prevWeight + weight;
        fasGraph.setEdge(e.v, e.w, edgeWeight);
        maxOut = Math.max(maxOut, fasGraph.node(e.v).out += weight);
        maxIn = Math.max(maxIn, fasGraph.node(e.w)["in"] += weight);
      });
      let buckets = range(maxOut + maxIn + 3).map(() => new List());
      let zeroIdx = maxIn + 1;
      fasGraph.nodes().forEach((v) => {
        assignBucket(buckets, zeroIdx, fasGraph.node(v));
      });
      return { graph: fasGraph, buckets, zeroIdx };
    }
    function assignBucket(buckets, zeroIdx, entry) {
      if (!entry.out) {
        buckets[0].enqueue(entry);
      } else if (!entry["in"]) {
        buckets[buckets.length - 1].enqueue(entry);
      } else {
        buckets[entry.out - entry["in"] + zeroIdx].enqueue(entry);
      }
    }
    function range(limit) {
      const range2 = [];
      for (let i = 0; i < limit; i++) {
        range2.push(i);
      }
      return range2;
    }
  }
});

// ../../node_modules/.pnpm/@dagrejs+dagre@1.1.8/node_modules/@dagrejs/dagre/lib/util.js
var require_util = __commonJS({
  "../../node_modules/.pnpm/@dagrejs+dagre@1.1.8/node_modules/@dagrejs/dagre/lib/util.js"(exports, module) {
    "use strict";
    var Graph = require_graphlib().Graph;
    module.exports = {
      addBorderNode,
      addDummyNode,
      applyWithChunking,
      asNonCompoundGraph,
      buildLayerMatrix,
      intersectRect,
      mapValues,
      maxRank,
      normalizeRanks,
      notime,
      partition,
      pick,
      predecessorWeights,
      range,
      removeEmptyRanks,
      simplify,
      successorWeights,
      time,
      uniqueId,
      zipObject
    };
    function addDummyNode(g, type, attrs, name) {
      var v = name;
      while (g.hasNode(v)) {
        v = uniqueId(name);
      }
      attrs.dummy = type;
      g.setNode(v, attrs);
      return v;
    }
    function simplify(g) {
      let simplified = new Graph().setGraph(g.graph());
      g.nodes().forEach((v) => simplified.setNode(v, g.node(v)));
      g.edges().forEach((e) => {
        let simpleLabel = simplified.edge(e.v, e.w) || { weight: 0, minlen: 1 };
        let label = g.edge(e);
        simplified.setEdge(e.v, e.w, {
          weight: simpleLabel.weight + label.weight,
          minlen: Math.max(simpleLabel.minlen, label.minlen)
        });
      });
      return simplified;
    }
    function asNonCompoundGraph(g) {
      let simplified = new Graph({ multigraph: g.isMultigraph() }).setGraph(g.graph());
      g.nodes().forEach((v) => {
        if (!g.children(v).length) {
          simplified.setNode(v, g.node(v));
        }
      });
      g.edges().forEach((e) => {
        simplified.setEdge(e, g.edge(e));
      });
      return simplified;
    }
    function successorWeights(g) {
      let weightMap = g.nodes().map((v) => {
        let sucs = {};
        g.outEdges(v).forEach((e) => {
          sucs[e.w] = (sucs[e.w] || 0) + g.edge(e).weight;
        });
        return sucs;
      });
      return zipObject(g.nodes(), weightMap);
    }
    function predecessorWeights(g) {
      let weightMap = g.nodes().map((v) => {
        let preds = {};
        g.inEdges(v).forEach((e) => {
          preds[e.v] = (preds[e.v] || 0) + g.edge(e).weight;
        });
        return preds;
      });
      return zipObject(g.nodes(), weightMap);
    }
    function intersectRect(rect, point) {
      let x = rect.x;
      let y = rect.y;
      let dx = point.x - x;
      let dy = point.y - y;
      let w = rect.width / 2;
      let h = rect.height / 2;
      if (!dx && !dy) {
        throw new Error("Not possible to find intersection inside of the rectangle");
      }
      let sx, sy;
      if (Math.abs(dy) * w > Math.abs(dx) * h) {
        if (dy < 0) {
          h = -h;
        }
        sx = h * dx / dy;
        sy = h;
      } else {
        if (dx < 0) {
          w = -w;
        }
        sx = w;
        sy = w * dy / dx;
      }
      return { x: x + sx, y: y + sy };
    }
    function buildLayerMatrix(g) {
      let layering = range(maxRank(g) + 1).map(() => []);
      g.nodes().forEach((v) => {
        let node = g.node(v);
        let rank = node.rank;
        if (rank !== void 0) {
          layering[rank][node.order] = v;
        }
      });
      return layering;
    }
    function normalizeRanks(g) {
      let nodeRanks = g.nodes().map((v) => {
        let rank = g.node(v).rank;
        if (rank === void 0) {
          return Number.MAX_VALUE;
        }
        return rank;
      });
      let min = applyWithChunking(Math.min, nodeRanks);
      g.nodes().forEach((v) => {
        let node = g.node(v);
        if (Object.hasOwn(node, "rank")) {
          node.rank -= min;
        }
      });
    }
    function removeEmptyRanks(g) {
      let nodeRanks = g.nodes().map((v) => g.node(v).rank);
      let offset = applyWithChunking(Math.min, nodeRanks);
      let layers = [];
      g.nodes().forEach((v) => {
        let rank = g.node(v).rank - offset;
        if (!layers[rank]) {
          layers[rank] = [];
        }
        layers[rank].push(v);
      });
      let delta = 0;
      let nodeRankFactor = g.graph().nodeRankFactor;
      Array.from(layers).forEach((vs, i) => {
        if (vs === void 0 && i % nodeRankFactor !== 0) {
          --delta;
        } else if (vs !== void 0 && delta) {
          vs.forEach((v) => g.node(v).rank += delta);
        }
      });
    }
    function addBorderNode(g, prefix, rank, order2) {
      let node = {
        width: 0,
        height: 0
      };
      if (arguments.length >= 4) {
        node.rank = rank;
        node.order = order2;
      }
      return addDummyNode(g, "border", node, prefix);
    }
    function splitToChunks(array, chunkSize = CHUNKING_THRESHOLD) {
      const chunks = [];
      for (let i = 0; i < array.length; i += chunkSize) {
        const chunk = array.slice(i, i + chunkSize);
        chunks.push(chunk);
      }
      return chunks;
    }
    var CHUNKING_THRESHOLD = 65535;
    function applyWithChunking(fn, argsArray) {
      if (argsArray.length > CHUNKING_THRESHOLD) {
        const chunks = splitToChunks(argsArray);
        return fn.apply(null, chunks.map((chunk) => fn.apply(null, chunk)));
      } else {
        return fn.apply(null, argsArray);
      }
    }
    function maxRank(g) {
      const nodes = g.nodes();
      const nodeRanks = nodes.map((v) => {
        let rank = g.node(v).rank;
        if (rank === void 0) {
          return Number.MIN_VALUE;
        }
        return rank;
      });
      return applyWithChunking(Math.max, nodeRanks);
    }
    function partition(collection, fn) {
      let result = { lhs: [], rhs: [] };
      collection.forEach((value) => {
        if (fn(value)) {
          result.lhs.push(value);
        } else {
          result.rhs.push(value);
        }
      });
      return result;
    }
    function time(name, fn) {
      let start = Date.now();
      try {
        return fn();
      } finally {
        console.log(name + " time: " + (Date.now() - start) + "ms");
      }
    }
    function notime(name, fn) {
      return fn();
    }
    var idCounter = 0;
    function uniqueId(prefix) {
      var id = ++idCounter;
      return prefix + ("" + id);
    }
    function range(start, limit, step = 1) {
      if (limit == null) {
        limit = start;
        start = 0;
      }
      let endCon = (i) => i < limit;
      if (step < 0) {
        endCon = (i) => limit < i;
      }
      const range2 = [];
      for (let i = start; endCon(i); i += step) {
        range2.push(i);
      }
      return range2;
    }
    function pick(source, keys) {
      const dest = {};
      for (const key of keys) {
        if (source[key] !== void 0) {
          dest[key] = source[key];
        }
      }
      return dest;
    }
    function mapValues(obj, funcOrProp) {
      let func = funcOrProp;
      if (typeof funcOrProp === "string") {
        func = (val) => val[funcOrProp];
      }
      return Object.entries(obj).reduce((acc, [k, v]) => {
        acc[k] = func(v, k);
        return acc;
      }, {});
    }
    function zipObject(props, values) {
      return props.reduce((acc, key, i) => {
        acc[key] = values[i];
        return acc;
      }, {});
    }
  }
});

// ../../node_modules/.pnpm/@dagrejs+dagre@1.1.8/node_modules/@dagrejs/dagre/lib/acyclic.js
var require_acyclic = __commonJS({
  "../../node_modules/.pnpm/@dagrejs+dagre@1.1.8/node_modules/@dagrejs/dagre/lib/acyclic.js"(exports, module) {
    "use strict";
    var greedyFAS = require_greedy_fas();
    var uniqueId = require_util().uniqueId;
    module.exports = {
      run: run2,
      undo
    };
    function run2(g) {
      let fas = g.graph().acyclicer === "greedy" ? greedyFAS(g, weightFn(g)) : dfsFAS(g);
      fas.forEach((e) => {
        let label = g.edge(e);
        g.removeEdge(e);
        label.forwardName = e.name;
        label.reversed = true;
        g.setEdge(e.w, e.v, label, uniqueId("rev"));
      });
      function weightFn(g2) {
        return (e) => {
          return g2.edge(e).weight;
        };
      }
    }
    function dfsFAS(g) {
      let fas = [];
      let stack = {};
      let visited = {};
      function dfs(v) {
        if (Object.hasOwn(visited, v)) {
          return;
        }
        visited[v] = true;
        stack[v] = true;
        g.outEdges(v).forEach((e) => {
          if (Object.hasOwn(stack, e.w)) {
            fas.push(e);
          } else {
            dfs(e.w);
          }
        });
        delete stack[v];
      }
      g.nodes().forEach(dfs);
      return fas;
    }
    function undo(g) {
      g.edges().forEach((e) => {
        let label = g.edge(e);
        if (label.reversed) {
          g.removeEdge(e);
          let forwardName = label.forwardName;
          delete label.reversed;
          delete label.forwardName;
          g.setEdge(e.w, e.v, label, forwardName);
        }
      });
    }
  }
});

// ../../node_modules/.pnpm/@dagrejs+dagre@1.1.8/node_modules/@dagrejs/dagre/lib/normalize.js
var require_normalize = __commonJS({
  "../../node_modules/.pnpm/@dagrejs+dagre@1.1.8/node_modules/@dagrejs/dagre/lib/normalize.js"(exports, module) {
    "use strict";
    var util = require_util();
    module.exports = {
      run: run2,
      undo
    };
    function run2(g) {
      g.graph().dummyChains = [];
      g.edges().forEach((edge) => normalizeEdge(g, edge));
    }
    function normalizeEdge(g, e) {
      let v = e.v;
      let vRank = g.node(v).rank;
      let w = e.w;
      let wRank = g.node(w).rank;
      let name = e.name;
      let edgeLabel = g.edge(e);
      let labelRank = edgeLabel.labelRank;
      if (wRank === vRank + 1) return;
      g.removeEdge(e);
      let dummy, attrs, i;
      for (i = 0, ++vRank; vRank < wRank; ++i, ++vRank) {
        edgeLabel.points = [];
        attrs = {
          width: 0,
          height: 0,
          edgeLabel,
          edgeObj: e,
          rank: vRank
        };
        dummy = util.addDummyNode(g, "edge", attrs, "_d");
        if (vRank === labelRank) {
          attrs.width = edgeLabel.width;
          attrs.height = edgeLabel.height;
          attrs.dummy = "edge-label";
          attrs.labelpos = edgeLabel.labelpos;
        }
        g.setEdge(v, dummy, { weight: edgeLabel.weight }, name);
        if (i === 0) {
          g.graph().dummyChains.push(dummy);
        }
        v = dummy;
      }
      g.setEdge(v, w, { weight: edgeLabel.weight }, name);
    }
    function undo(g) {
      g.graph().dummyChains.forEach((v) => {
        let node = g.node(v);
        let origLabel = node.edgeLabel;
        let w;
        g.setEdge(node.edgeObj, origLabel);
        while (node.dummy) {
          w = g.successors(v)[0];
          g.removeNode(v);
          origLabel.points.push({ x: node.x, y: node.y });
          if (node.dummy === "edge-label") {
            origLabel.x = node.x;
            origLabel.y = node.y;
            origLabel.width = node.width;
            origLabel.height = node.height;
          }
          v = w;
          node = g.node(v);
        }
      });
    }
  }
});

// ../../node_modules/.pnpm/@dagrejs+dagre@1.1.8/node_modules/@dagrejs/dagre/lib/rank/util.js
var require_util2 = __commonJS({
  "../../node_modules/.pnpm/@dagrejs+dagre@1.1.8/node_modules/@dagrejs/dagre/lib/rank/util.js"(exports, module) {
    "use strict";
    var { applyWithChunking } = require_util();
    module.exports = {
      longestPath,
      slack
    };
    function longestPath(g) {
      var visited = {};
      function dfs(v) {
        var label = g.node(v);
        if (Object.hasOwn(visited, v)) {
          return label.rank;
        }
        visited[v] = true;
        let outEdgesMinLens = g.outEdges(v).map((e) => {
          if (e == null) {
            return Number.POSITIVE_INFINITY;
          }
          return dfs(e.w) - g.edge(e).minlen;
        });
        var rank = applyWithChunking(Math.min, outEdgesMinLens);
        if (rank === Number.POSITIVE_INFINITY) {
          rank = 0;
        }
        return label.rank = rank;
      }
      g.sources().forEach(dfs);
    }
    function slack(g, e) {
      return g.node(e.w).rank - g.node(e.v).rank - g.edge(e).minlen;
    }
  }
});

// ../../node_modules/.pnpm/@dagrejs+dagre@1.1.8/node_modules/@dagrejs/dagre/lib/rank/feasible-tree.js
var require_feasible_tree = __commonJS({
  "../../node_modules/.pnpm/@dagrejs+dagre@1.1.8/node_modules/@dagrejs/dagre/lib/rank/feasible-tree.js"(exports, module) {
    "use strict";
    var Graph = require_graphlib().Graph;
    var slack = require_util2().slack;
    module.exports = feasibleTree;
    function feasibleTree(g) {
      var t = new Graph({ directed: false });
      var start = g.nodes()[0];
      var size = g.nodeCount();
      t.setNode(start, {});
      var edge, delta;
      while (tightTree(t, g) < size) {
        edge = findMinSlackEdge(t, g);
        delta = t.hasNode(edge.v) ? slack(g, edge) : -slack(g, edge);
        shiftRanks(t, g, delta);
      }
      return t;
    }
    function tightTree(t, g) {
      function dfs(v) {
        g.nodeEdges(v).forEach((e) => {
          var edgeV = e.v, w = v === edgeV ? e.w : edgeV;
          if (!t.hasNode(w) && !slack(g, e)) {
            t.setNode(w, {});
            t.setEdge(v, w, {});
            dfs(w);
          }
        });
      }
      t.nodes().forEach(dfs);
      return t.nodeCount();
    }
    function findMinSlackEdge(t, g) {
      const edges = g.edges();
      return edges.reduce((acc, edge) => {
        let edgeSlack = Number.POSITIVE_INFINITY;
        if (t.hasNode(edge.v) !== t.hasNode(edge.w)) {
          edgeSlack = slack(g, edge);
        }
        if (edgeSlack < acc[0]) {
          return [edgeSlack, edge];
        }
        return acc;
      }, [Number.POSITIVE_INFINITY, null])[1];
    }
    function shiftRanks(t, g, delta) {
      t.nodes().forEach((v) => g.node(v).rank += delta);
    }
  }
});

// ../../node_modules/.pnpm/@dagrejs+dagre@1.1.8/node_modules/@dagrejs/dagre/lib/rank/network-simplex.js
var require_network_simplex = __commonJS({
  "../../node_modules/.pnpm/@dagrejs+dagre@1.1.8/node_modules/@dagrejs/dagre/lib/rank/network-simplex.js"(exports, module) {
    "use strict";
    var feasibleTree = require_feasible_tree();
    var slack = require_util2().slack;
    var initRank = require_util2().longestPath;
    var preorder = require_graphlib().alg.preorder;
    var postorder = require_graphlib().alg.postorder;
    var simplify = require_util().simplify;
    module.exports = networkSimplex;
    networkSimplex.initLowLimValues = initLowLimValues;
    networkSimplex.initCutValues = initCutValues;
    networkSimplex.calcCutValue = calcCutValue;
    networkSimplex.leaveEdge = leaveEdge;
    networkSimplex.enterEdge = enterEdge;
    networkSimplex.exchangeEdges = exchangeEdges;
    function networkSimplex(g) {
      g = simplify(g);
      initRank(g);
      var t = feasibleTree(g);
      initLowLimValues(t);
      initCutValues(t, g);
      var e, f2;
      while (e = leaveEdge(t)) {
        f2 = enterEdge(t, g, e);
        exchangeEdges(t, g, e, f2);
      }
    }
    function initCutValues(t, g) {
      var vs = postorder(t, t.nodes());
      vs = vs.slice(0, vs.length - 1);
      vs.forEach((v) => assignCutValue(t, g, v));
    }
    function assignCutValue(t, g, child) {
      var childLab = t.node(child);
      var parent = childLab.parent;
      t.edge(child, parent).cutvalue = calcCutValue(t, g, child);
    }
    function calcCutValue(t, g, child) {
      var childLab = t.node(child);
      var parent = childLab.parent;
      var childIsTail = true;
      var graphEdge = g.edge(child, parent);
      var cutValue = 0;
      if (!graphEdge) {
        childIsTail = false;
        graphEdge = g.edge(parent, child);
      }
      cutValue = graphEdge.weight;
      g.nodeEdges(child).forEach((e) => {
        var isOutEdge = e.v === child, other = isOutEdge ? e.w : e.v;
        if (other !== parent) {
          var pointsToHead = isOutEdge === childIsTail, otherWeight = g.edge(e).weight;
          cutValue += pointsToHead ? otherWeight : -otherWeight;
          if (isTreeEdge(t, child, other)) {
            var otherCutValue = t.edge(child, other).cutvalue;
            cutValue += pointsToHead ? -otherCutValue : otherCutValue;
          }
        }
      });
      return cutValue;
    }
    function initLowLimValues(tree, root) {
      if (arguments.length < 2) {
        root = tree.nodes()[0];
      }
      dfsAssignLowLim(tree, {}, 1, root);
    }
    function dfsAssignLowLim(tree, visited, nextLim, v, parent) {
      var low = nextLim;
      var label = tree.node(v);
      visited[v] = true;
      tree.neighbors(v).forEach((w) => {
        if (!Object.hasOwn(visited, w)) {
          nextLim = dfsAssignLowLim(tree, visited, nextLim, w, v);
        }
      });
      label.low = low;
      label.lim = nextLim++;
      if (parent) {
        label.parent = parent;
      } else {
        delete label.parent;
      }
      return nextLim;
    }
    function leaveEdge(tree) {
      return tree.edges().find((e) => tree.edge(e).cutvalue < 0);
    }
    function enterEdge(t, g, edge) {
      var v = edge.v;
      var w = edge.w;
      if (!g.hasEdge(v, w)) {
        v = edge.w;
        w = edge.v;
      }
      var vLabel = t.node(v);
      var wLabel = t.node(w);
      var tailLabel = vLabel;
      var flip = false;
      if (vLabel.lim > wLabel.lim) {
        tailLabel = wLabel;
        flip = true;
      }
      var candidates = g.edges().filter((edge2) => {
        return flip === isDescendant(t, t.node(edge2.v), tailLabel) && flip !== isDescendant(t, t.node(edge2.w), tailLabel);
      });
      return candidates.reduce((acc, edge2) => {
        if (slack(g, edge2) < slack(g, acc)) {
          return edge2;
        }
        return acc;
      });
    }
    function exchangeEdges(t, g, e, f2) {
      var v = e.v;
      var w = e.w;
      t.removeEdge(v, w);
      t.setEdge(f2.v, f2.w, {});
      initLowLimValues(t);
      initCutValues(t, g);
      updateRanks(t, g);
    }
    function updateRanks(t, g) {
      var root = t.nodes().find((v) => !g.node(v).parent);
      var vs = preorder(t, root);
      vs = vs.slice(1);
      vs.forEach((v) => {
        var parent = t.node(v).parent, edge = g.edge(v, parent), flipped = false;
        if (!edge) {
          edge = g.edge(parent, v);
          flipped = true;
        }
        g.node(v).rank = g.node(parent).rank + (flipped ? edge.minlen : -edge.minlen);
      });
    }
    function isTreeEdge(tree, u, v) {
      return tree.hasEdge(u, v);
    }
    function isDescendant(tree, vLabel, rootLabel) {
      return rootLabel.low <= vLabel.lim && vLabel.lim <= rootLabel.lim;
    }
  }
});

// ../../node_modules/.pnpm/@dagrejs+dagre@1.1.8/node_modules/@dagrejs/dagre/lib/rank/index.js
var require_rank = __commonJS({
  "../../node_modules/.pnpm/@dagrejs+dagre@1.1.8/node_modules/@dagrejs/dagre/lib/rank/index.js"(exports, module) {
    "use strict";
    var rankUtil = require_util2();
    var longestPath = rankUtil.longestPath;
    var feasibleTree = require_feasible_tree();
    var networkSimplex = require_network_simplex();
    module.exports = rank;
    function rank(g) {
      var ranker = g.graph().ranker;
      if (ranker instanceof Function) {
        return ranker(g);
      }
      switch (g.graph().ranker) {
        case "network-simplex":
          networkSimplexRanker(g);
          break;
        case "tight-tree":
          tightTreeRanker(g);
          break;
        case "longest-path":
          longestPathRanker(g);
          break;
        case "none":
          break;
        default:
          networkSimplexRanker(g);
      }
    }
    var longestPathRanker = longestPath;
    function tightTreeRanker(g) {
      longestPath(g);
      feasibleTree(g);
    }
    function networkSimplexRanker(g) {
      networkSimplex(g);
    }
  }
});

// ../../node_modules/.pnpm/@dagrejs+dagre@1.1.8/node_modules/@dagrejs/dagre/lib/parent-dummy-chains.js
var require_parent_dummy_chains = __commonJS({
  "../../node_modules/.pnpm/@dagrejs+dagre@1.1.8/node_modules/@dagrejs/dagre/lib/parent-dummy-chains.js"(exports, module) {
    module.exports = parentDummyChains;
    function parentDummyChains(g) {
      let postorderNums = postorder(g);
      g.graph().dummyChains.forEach((v) => {
        let node = g.node(v);
        let edgeObj = node.edgeObj;
        let pathData = findPath(g, postorderNums, edgeObj.v, edgeObj.w);
        let path = pathData.path;
        let lca = pathData.lca;
        let pathIdx = 0;
        let pathV = path[pathIdx];
        let ascending = true;
        while (v !== edgeObj.w) {
          node = g.node(v);
          if (ascending) {
            while ((pathV = path[pathIdx]) !== lca && g.node(pathV).maxRank < node.rank) {
              pathIdx++;
            }
            if (pathV === lca) {
              ascending = false;
            }
          }
          if (!ascending) {
            while (pathIdx < path.length - 1 && g.node(pathV = path[pathIdx + 1]).minRank <= node.rank) {
              pathIdx++;
            }
            pathV = path[pathIdx];
          }
          g.setParent(v, pathV);
          v = g.successors(v)[0];
        }
      });
    }
    function findPath(g, postorderNums, v, w) {
      let vPath = [];
      let wPath = [];
      let low = Math.min(postorderNums[v].low, postorderNums[w].low);
      let lim = Math.max(postorderNums[v].lim, postorderNums[w].lim);
      let parent;
      let lca;
      parent = v;
      do {
        parent = g.parent(parent);
        vPath.push(parent);
      } while (parent && (postorderNums[parent].low > low || lim > postorderNums[parent].lim));
      lca = parent;
      parent = w;
      while ((parent = g.parent(parent)) !== lca) {
        wPath.push(parent);
      }
      return { path: vPath.concat(wPath.reverse()), lca };
    }
    function postorder(g) {
      let result = {};
      let lim = 0;
      function dfs(v) {
        let low = lim;
        g.children(v).forEach(dfs);
        result[v] = { low, lim: lim++ };
      }
      g.children().forEach(dfs);
      return result;
    }
  }
});

// ../../node_modules/.pnpm/@dagrejs+dagre@1.1.8/node_modules/@dagrejs/dagre/lib/nesting-graph.js
var require_nesting_graph = __commonJS({
  "../../node_modules/.pnpm/@dagrejs+dagre@1.1.8/node_modules/@dagrejs/dagre/lib/nesting-graph.js"(exports, module) {
    var util = require_util();
    module.exports = {
      run: run2,
      cleanup
    };
    function run2(g) {
      let root = util.addDummyNode(g, "root", {}, "_root");
      let depths = treeDepths(g);
      let depthsArr = Object.values(depths);
      let height = util.applyWithChunking(Math.max, depthsArr) - 1;
      let nodeSep = 2 * height + 1;
      g.graph().nestingRoot = root;
      g.edges().forEach((e) => g.edge(e).minlen *= nodeSep);
      let weight = sumWeights(g) + 1;
      g.children().forEach((child) => dfs(g, root, nodeSep, weight, height, depths, child));
      g.graph().nodeRankFactor = nodeSep;
    }
    function dfs(g, root, nodeSep, weight, height, depths, v) {
      let children = g.children(v);
      if (!children.length) {
        if (v !== root) {
          g.setEdge(root, v, { weight: 0, minlen: nodeSep });
        }
        return;
      }
      let top = util.addBorderNode(g, "_bt");
      let bottom = util.addBorderNode(g, "_bb");
      let label = g.node(v);
      g.setParent(top, v);
      label.borderTop = top;
      g.setParent(bottom, v);
      label.borderBottom = bottom;
      children.forEach((child) => {
        dfs(g, root, nodeSep, weight, height, depths, child);
        let childNode = g.node(child);
        let childTop = childNode.borderTop ? childNode.borderTop : child;
        let childBottom = childNode.borderBottom ? childNode.borderBottom : child;
        let thisWeight = childNode.borderTop ? weight : 2 * weight;
        let minlen = childTop !== childBottom ? 1 : height - depths[v] + 1;
        g.setEdge(top, childTop, {
          weight: thisWeight,
          minlen,
          nestingEdge: true
        });
        g.setEdge(childBottom, bottom, {
          weight: thisWeight,
          minlen,
          nestingEdge: true
        });
      });
      if (!g.parent(v)) {
        g.setEdge(root, top, { weight: 0, minlen: height + depths[v] });
      }
    }
    function treeDepths(g) {
      var depths = {};
      function dfs2(v, depth) {
        var children = g.children(v);
        if (children && children.length) {
          children.forEach((child) => dfs2(child, depth + 1));
        }
        depths[v] = depth;
      }
      g.children().forEach((v) => dfs2(v, 1));
      return depths;
    }
    function sumWeights(g) {
      return g.edges().reduce((acc, e) => acc + g.edge(e).weight, 0);
    }
    function cleanup(g) {
      var graphLabel = g.graph();
      g.removeNode(graphLabel.nestingRoot);
      delete graphLabel.nestingRoot;
      g.edges().forEach((e) => {
        var edge = g.edge(e);
        if (edge.nestingEdge) {
          g.removeEdge(e);
        }
      });
    }
  }
});

// ../../node_modules/.pnpm/@dagrejs+dagre@1.1.8/node_modules/@dagrejs/dagre/lib/add-border-segments.js
var require_add_border_segments = __commonJS({
  "../../node_modules/.pnpm/@dagrejs+dagre@1.1.8/node_modules/@dagrejs/dagre/lib/add-border-segments.js"(exports, module) {
    var util = require_util();
    module.exports = addBorderSegments;
    function addBorderSegments(g) {
      function dfs(v) {
        let children = g.children(v);
        let node = g.node(v);
        if (children.length) {
          children.forEach(dfs);
        }
        if (Object.hasOwn(node, "minRank")) {
          node.borderLeft = [];
          node.borderRight = [];
          for (let rank = node.minRank, maxRank = node.maxRank + 1; rank < maxRank; ++rank) {
            addBorderNode(g, "borderLeft", "_bl", v, node, rank);
            addBorderNode(g, "borderRight", "_br", v, node, rank);
          }
        }
      }
      g.children().forEach(dfs);
    }
    function addBorderNode(g, prop, prefix, sg, sgNode, rank) {
      let label = { width: 0, height: 0, rank, borderType: prop };
      let prev = sgNode[prop][rank - 1];
      let curr = util.addDummyNode(g, "border", label, prefix);
      sgNode[prop][rank] = curr;
      g.setParent(curr, sg);
      if (prev) {
        g.setEdge(prev, curr, { weight: 1 });
      }
    }
  }
});

// ../../node_modules/.pnpm/@dagrejs+dagre@1.1.8/node_modules/@dagrejs/dagre/lib/coordinate-system.js
var require_coordinate_system = __commonJS({
  "../../node_modules/.pnpm/@dagrejs+dagre@1.1.8/node_modules/@dagrejs/dagre/lib/coordinate-system.js"(exports, module) {
    "use strict";
    module.exports = {
      adjust,
      undo
    };
    function adjust(g) {
      let rankDir = g.graph().rankdir.toLowerCase();
      if (rankDir === "lr" || rankDir === "rl") {
        swapWidthHeight(g);
      }
    }
    function undo(g) {
      let rankDir = g.graph().rankdir.toLowerCase();
      if (rankDir === "bt" || rankDir === "rl") {
        reverseY(g);
      }
      if (rankDir === "lr" || rankDir === "rl") {
        swapXY(g);
        swapWidthHeight(g);
      }
    }
    function swapWidthHeight(g) {
      g.nodes().forEach((v) => swapWidthHeightOne(g.node(v)));
      g.edges().forEach((e) => swapWidthHeightOne(g.edge(e)));
    }
    function swapWidthHeightOne(attrs) {
      let w = attrs.width;
      attrs.width = attrs.height;
      attrs.height = w;
    }
    function reverseY(g) {
      g.nodes().forEach((v) => reverseYOne(g.node(v)));
      g.edges().forEach((e) => {
        let edge = g.edge(e);
        edge.points.forEach(reverseYOne);
        if (Object.hasOwn(edge, "y")) {
          reverseYOne(edge);
        }
      });
    }
    function reverseYOne(attrs) {
      attrs.y = -attrs.y;
    }
    function swapXY(g) {
      g.nodes().forEach((v) => swapXYOne(g.node(v)));
      g.edges().forEach((e) => {
        let edge = g.edge(e);
        edge.points.forEach(swapXYOne);
        if (Object.hasOwn(edge, "x")) {
          swapXYOne(edge);
        }
      });
    }
    function swapXYOne(attrs) {
      let x = attrs.x;
      attrs.x = attrs.y;
      attrs.y = x;
    }
  }
});

// ../../node_modules/.pnpm/@dagrejs+dagre@1.1.8/node_modules/@dagrejs/dagre/lib/order/init-order.js
var require_init_order = __commonJS({
  "../../node_modules/.pnpm/@dagrejs+dagre@1.1.8/node_modules/@dagrejs/dagre/lib/order/init-order.js"(exports, module) {
    "use strict";
    var util = require_util();
    module.exports = initOrder;
    function initOrder(g) {
      let visited = {};
      let simpleNodes = g.nodes().filter((v) => !g.children(v).length);
      let simpleNodesRanks = simpleNodes.map((v) => g.node(v).rank);
      let maxRank = util.applyWithChunking(Math.max, simpleNodesRanks);
      let layers = util.range(maxRank + 1).map(() => []);
      function dfs(v) {
        if (visited[v]) return;
        visited[v] = true;
        let node = g.node(v);
        layers[node.rank].push(v);
        g.successors(v).forEach(dfs);
      }
      let orderedVs = simpleNodes.sort((a, b) => g.node(a).rank - g.node(b).rank);
      orderedVs.forEach(dfs);
      return layers;
    }
  }
});

// ../../node_modules/.pnpm/@dagrejs+dagre@1.1.8/node_modules/@dagrejs/dagre/lib/order/cross-count.js
var require_cross_count = __commonJS({
  "../../node_modules/.pnpm/@dagrejs+dagre@1.1.8/node_modules/@dagrejs/dagre/lib/order/cross-count.js"(exports, module) {
    "use strict";
    var zipObject = require_util().zipObject;
    module.exports = crossCount;
    function crossCount(g, layering) {
      let cc = 0;
      for (let i = 1; i < layering.length; ++i) {
        cc += twoLayerCrossCount(g, layering[i - 1], layering[i]);
      }
      return cc;
    }
    function twoLayerCrossCount(g, northLayer, southLayer) {
      let southPos = zipObject(southLayer, southLayer.map((v, i) => i));
      let southEntries = northLayer.flatMap((v) => {
        return g.outEdges(v).map((e) => {
          return { pos: southPos[e.w], weight: g.edge(e).weight };
        }).sort((a, b) => a.pos - b.pos);
      });
      let firstIndex = 1;
      while (firstIndex < southLayer.length) firstIndex <<= 1;
      let treeSize = 2 * firstIndex - 1;
      firstIndex -= 1;
      let tree = new Array(treeSize).fill(0);
      let cc = 0;
      southEntries.forEach((entry) => {
        let index = entry.pos + firstIndex;
        tree[index] += entry.weight;
        let weightSum = 0;
        while (index > 0) {
          if (index % 2) {
            weightSum += tree[index + 1];
          }
          index = index - 1 >> 1;
          tree[index] += entry.weight;
        }
        cc += entry.weight * weightSum;
      });
      return cc;
    }
  }
});

// ../../node_modules/.pnpm/@dagrejs+dagre@1.1.8/node_modules/@dagrejs/dagre/lib/order/barycenter.js
var require_barycenter = __commonJS({
  "../../node_modules/.pnpm/@dagrejs+dagre@1.1.8/node_modules/@dagrejs/dagre/lib/order/barycenter.js"(exports, module) {
    module.exports = barycenter;
    function barycenter(g, movable = []) {
      return movable.map((v) => {
        let inV = g.inEdges(v);
        if (!inV.length) {
          return { v };
        } else {
          let result = inV.reduce((acc, e) => {
            let edge = g.edge(e), nodeU = g.node(e.v);
            return {
              sum: acc.sum + edge.weight * nodeU.order,
              weight: acc.weight + edge.weight
            };
          }, { sum: 0, weight: 0 });
          return {
            v,
            barycenter: result.sum / result.weight,
            weight: result.weight
          };
        }
      });
    }
  }
});

// ../../node_modules/.pnpm/@dagrejs+dagre@1.1.8/node_modules/@dagrejs/dagre/lib/order/resolve-conflicts.js
var require_resolve_conflicts = __commonJS({
  "../../node_modules/.pnpm/@dagrejs+dagre@1.1.8/node_modules/@dagrejs/dagre/lib/order/resolve-conflicts.js"(exports, module) {
    "use strict";
    var util = require_util();
    module.exports = resolveConflicts;
    function resolveConflicts(entries, cg) {
      let mappedEntries = {};
      entries.forEach((entry, i) => {
        let tmp = mappedEntries[entry.v] = {
          indegree: 0,
          "in": [],
          out: [],
          vs: [entry.v],
          i
        };
        if (entry.barycenter !== void 0) {
          tmp.barycenter = entry.barycenter;
          tmp.weight = entry.weight;
        }
      });
      cg.edges().forEach((e) => {
        let entryV = mappedEntries[e.v];
        let entryW = mappedEntries[e.w];
        if (entryV !== void 0 && entryW !== void 0) {
          entryW.indegree++;
          entryV.out.push(mappedEntries[e.w]);
        }
      });
      let sourceSet = Object.values(mappedEntries).filter((entry) => !entry.indegree);
      return doResolveConflicts(sourceSet);
    }
    function doResolveConflicts(sourceSet) {
      let entries = [];
      function handleIn(vEntry) {
        return (uEntry) => {
          if (uEntry.merged) {
            return;
          }
          if (uEntry.barycenter === void 0 || vEntry.barycenter === void 0 || uEntry.barycenter >= vEntry.barycenter) {
            mergeEntries(vEntry, uEntry);
          }
        };
      }
      function handleOut(vEntry) {
        return (wEntry) => {
          wEntry["in"].push(vEntry);
          if (--wEntry.indegree === 0) {
            sourceSet.push(wEntry);
          }
        };
      }
      while (sourceSet.length) {
        let entry = sourceSet.pop();
        entries.push(entry);
        entry["in"].reverse().forEach(handleIn(entry));
        entry.out.forEach(handleOut(entry));
      }
      return entries.filter((entry) => !entry.merged).map((entry) => {
        return util.pick(entry, ["vs", "i", "barycenter", "weight"]);
      });
    }
    function mergeEntries(target, source) {
      let sum = 0;
      let weight = 0;
      if (target.weight) {
        sum += target.barycenter * target.weight;
        weight += target.weight;
      }
      if (source.weight) {
        sum += source.barycenter * source.weight;
        weight += source.weight;
      }
      target.vs = source.vs.concat(target.vs);
      target.barycenter = sum / weight;
      target.weight = weight;
      target.i = Math.min(source.i, target.i);
      source.merged = true;
    }
  }
});

// ../../node_modules/.pnpm/@dagrejs+dagre@1.1.8/node_modules/@dagrejs/dagre/lib/order/sort.js
var require_sort = __commonJS({
  "../../node_modules/.pnpm/@dagrejs+dagre@1.1.8/node_modules/@dagrejs/dagre/lib/order/sort.js"(exports, module) {
    var util = require_util();
    module.exports = sort;
    function sort(entries, biasRight) {
      let parts = util.partition(entries, (entry) => {
        return Object.hasOwn(entry, "barycenter");
      });
      let sortable = parts.lhs, unsortable = parts.rhs.sort((a, b) => b.i - a.i), vs = [], sum = 0, weight = 0, vsIndex = 0;
      sortable.sort(compareWithBias(!!biasRight));
      vsIndex = consumeUnsortable(vs, unsortable, vsIndex);
      sortable.forEach((entry) => {
        vsIndex += entry.vs.length;
        vs.push(entry.vs);
        sum += entry.barycenter * entry.weight;
        weight += entry.weight;
        vsIndex = consumeUnsortable(vs, unsortable, vsIndex);
      });
      let result = { vs: vs.flat(true) };
      if (weight) {
        result.barycenter = sum / weight;
        result.weight = weight;
      }
      return result;
    }
    function consumeUnsortable(vs, unsortable, index) {
      let last;
      while (unsortable.length && (last = unsortable[unsortable.length - 1]).i <= index) {
        unsortable.pop();
        vs.push(last.vs);
        index++;
      }
      return index;
    }
    function compareWithBias(bias) {
      return (entryV, entryW) => {
        if (entryV.barycenter < entryW.barycenter) {
          return -1;
        } else if (entryV.barycenter > entryW.barycenter) {
          return 1;
        }
        return !bias ? entryV.i - entryW.i : entryW.i - entryV.i;
      };
    }
  }
});

// ../../node_modules/.pnpm/@dagrejs+dagre@1.1.8/node_modules/@dagrejs/dagre/lib/order/sort-subgraph.js
var require_sort_subgraph = __commonJS({
  "../../node_modules/.pnpm/@dagrejs+dagre@1.1.8/node_modules/@dagrejs/dagre/lib/order/sort-subgraph.js"(exports, module) {
    var barycenter = require_barycenter();
    var resolveConflicts = require_resolve_conflicts();
    var sort = require_sort();
    module.exports = sortSubgraph;
    function sortSubgraph(g, v, cg, biasRight) {
      let movable = g.children(v);
      let node = g.node(v);
      let bl = node ? node.borderLeft : void 0;
      let br = node ? node.borderRight : void 0;
      let subgraphs = {};
      if (bl) {
        movable = movable.filter((w) => w !== bl && w !== br);
      }
      let barycenters = barycenter(g, movable);
      barycenters.forEach((entry) => {
        if (g.children(entry.v).length) {
          let subgraphResult = sortSubgraph(g, entry.v, cg, biasRight);
          subgraphs[entry.v] = subgraphResult;
          if (Object.hasOwn(subgraphResult, "barycenter")) {
            mergeBarycenters(entry, subgraphResult);
          }
        }
      });
      let entries = resolveConflicts(barycenters, cg);
      expandSubgraphs(entries, subgraphs);
      let result = sort(entries, biasRight);
      if (bl) {
        result.vs = [bl, result.vs, br].flat(true);
        if (g.predecessors(bl).length) {
          let blPred = g.node(g.predecessors(bl)[0]), brPred = g.node(g.predecessors(br)[0]);
          if (!Object.hasOwn(result, "barycenter")) {
            result.barycenter = 0;
            result.weight = 0;
          }
          result.barycenter = (result.barycenter * result.weight + blPred.order + brPred.order) / (result.weight + 2);
          result.weight += 2;
        }
      }
      return result;
    }
    function expandSubgraphs(entries, subgraphs) {
      entries.forEach((entry) => {
        entry.vs = entry.vs.flatMap((v) => {
          if (subgraphs[v]) {
            return subgraphs[v].vs;
          }
          return v;
        });
      });
    }
    function mergeBarycenters(target, other) {
      if (target.barycenter !== void 0) {
        target.barycenter = (target.barycenter * target.weight + other.barycenter * other.weight) / (target.weight + other.weight);
        target.weight += other.weight;
      } else {
        target.barycenter = other.barycenter;
        target.weight = other.weight;
      }
    }
  }
});

// ../../node_modules/.pnpm/@dagrejs+dagre@1.1.8/node_modules/@dagrejs/dagre/lib/order/build-layer-graph.js
var require_build_layer_graph = __commonJS({
  "../../node_modules/.pnpm/@dagrejs+dagre@1.1.8/node_modules/@dagrejs/dagre/lib/order/build-layer-graph.js"(exports, module) {
    var Graph = require_graphlib().Graph;
    var util = require_util();
    module.exports = buildLayerGraph;
    function buildLayerGraph(g, rank, relationship, nodesWithRank) {
      if (!nodesWithRank) {
        nodesWithRank = g.nodes();
      }
      let root = createRootNode(g), result = new Graph({ compound: true }).setGraph({ root }).setDefaultNodeLabel((v) => g.node(v));
      nodesWithRank.forEach((v) => {
        let node = g.node(v), parent = g.parent(v);
        if (node.rank === rank || node.minRank <= rank && rank <= node.maxRank) {
          result.setNode(v);
          result.setParent(v, parent || root);
          g[relationship](v).forEach((e) => {
            let u = e.v === v ? e.w : e.v, edge = result.edge(u, v), weight = edge !== void 0 ? edge.weight : 0;
            result.setEdge(u, v, { weight: g.edge(e).weight + weight });
          });
          if (Object.hasOwn(node, "minRank")) {
            result.setNode(v, {
              borderLeft: node.borderLeft[rank],
              borderRight: node.borderRight[rank]
            });
          }
        }
      });
      return result;
    }
    function createRootNode(g) {
      var v;
      while (g.hasNode(v = util.uniqueId("_root"))) ;
      return v;
    }
  }
});

// ../../node_modules/.pnpm/@dagrejs+dagre@1.1.8/node_modules/@dagrejs/dagre/lib/order/add-subgraph-constraints.js
var require_add_subgraph_constraints = __commonJS({
  "../../node_modules/.pnpm/@dagrejs+dagre@1.1.8/node_modules/@dagrejs/dagre/lib/order/add-subgraph-constraints.js"(exports, module) {
    module.exports = addSubgraphConstraints;
    function addSubgraphConstraints(g, cg, vs) {
      let prev = {}, rootPrev;
      vs.forEach((v) => {
        let child = g.parent(v), parent, prevChild;
        while (child) {
          parent = g.parent(child);
          if (parent) {
            prevChild = prev[parent];
            prev[parent] = child;
          } else {
            prevChild = rootPrev;
            rootPrev = child;
          }
          if (prevChild && prevChild !== child) {
            cg.setEdge(prevChild, child);
            return;
          }
          child = parent;
        }
      });
    }
  }
});

// ../../node_modules/.pnpm/@dagrejs+dagre@1.1.8/node_modules/@dagrejs/dagre/lib/order/index.js
var require_order = __commonJS({
  "../../node_modules/.pnpm/@dagrejs+dagre@1.1.8/node_modules/@dagrejs/dagre/lib/order/index.js"(exports, module) {
    "use strict";
    var initOrder = require_init_order();
    var crossCount = require_cross_count();
    var sortSubgraph = require_sort_subgraph();
    var buildLayerGraph = require_build_layer_graph();
    var addSubgraphConstraints = require_add_subgraph_constraints();
    var Graph = require_graphlib().Graph;
    var util = require_util();
    module.exports = order2;
    function order2(g, opts) {
      if (opts && typeof opts.customOrder === "function") {
        opts.customOrder(g, order2);
        return;
      }
      let maxRank = util.maxRank(g), downLayerGraphs = buildLayerGraphs(g, util.range(1, maxRank + 1), "inEdges"), upLayerGraphs = buildLayerGraphs(g, util.range(maxRank - 1, -1, -1), "outEdges");
      let layering = initOrder(g);
      assignOrder(g, layering);
      if (opts && opts.disableOptimalOrderHeuristic) {
        return;
      }
      let bestCC = Number.POSITIVE_INFINITY, best;
      for (let i = 0, lastBest = 0; lastBest < 4; ++i, ++lastBest) {
        sweepLayerGraphs(i % 2 ? downLayerGraphs : upLayerGraphs, i % 4 >= 2);
        layering = util.buildLayerMatrix(g);
        let cc = crossCount(g, layering);
        if (cc < bestCC) {
          lastBest = 0;
          best = Object.assign({}, layering);
          bestCC = cc;
        }
      }
      assignOrder(g, best);
    }
    function buildLayerGraphs(g, ranks, relationship) {
      const nodesByRank = /* @__PURE__ */ new Map();
      const addNodeToRank = (rank, node) => {
        if (!nodesByRank.has(rank)) {
          nodesByRank.set(rank, []);
        }
        nodesByRank.get(rank).push(node);
      };
      for (const v of g.nodes()) {
        const node = g.node(v);
        if (typeof node.rank === "number") {
          addNodeToRank(node.rank, v);
        }
        if (typeof node.minRank === "number" && typeof node.maxRank === "number") {
          for (let r = node.minRank; r <= node.maxRank; r++) {
            if (r !== node.rank) {
              addNodeToRank(r, v);
            }
          }
        }
      }
      return ranks.map(function(rank) {
        return buildLayerGraph(g, rank, relationship, nodesByRank.get(rank) || []);
      });
    }
    function sweepLayerGraphs(layerGraphs, biasRight) {
      let cg = new Graph();
      layerGraphs.forEach(function(lg) {
        let root = lg.graph().root;
        let sorted = sortSubgraph(lg, root, cg, biasRight);
        sorted.vs.forEach((v, i) => lg.node(v).order = i);
        addSubgraphConstraints(lg, cg, sorted.vs);
      });
    }
    function assignOrder(g, layering) {
      Object.values(layering).forEach((layer) => layer.forEach((v, i) => g.node(v).order = i));
    }
  }
});

// ../../node_modules/.pnpm/@dagrejs+dagre@1.1.8/node_modules/@dagrejs/dagre/lib/position/bk.js
var require_bk = __commonJS({
  "../../node_modules/.pnpm/@dagrejs+dagre@1.1.8/node_modules/@dagrejs/dagre/lib/position/bk.js"(exports, module) {
    "use strict";
    var Graph = require_graphlib().Graph;
    var util = require_util();
    module.exports = {
      positionX,
      findType1Conflicts,
      findType2Conflicts,
      addConflict,
      hasConflict,
      verticalAlignment,
      horizontalCompaction,
      alignCoordinates,
      findSmallestWidthAlignment,
      balance
    };
    function findType1Conflicts(g, layering) {
      let conflicts = {};
      function visitLayer(prevLayer, layer) {
        let k0 = 0, scanPos = 0, prevLayerLength = prevLayer.length, lastNode = layer[layer.length - 1];
        layer.forEach((v, i) => {
          let w = findOtherInnerSegmentNode(g, v), k1 = w ? g.node(w).order : prevLayerLength;
          if (w || v === lastNode) {
            layer.slice(scanPos, i + 1).forEach((scanNode) => {
              g.predecessors(scanNode).forEach((u) => {
                let uLabel = g.node(u), uPos = uLabel.order;
                if ((uPos < k0 || k1 < uPos) && !(uLabel.dummy && g.node(scanNode).dummy)) {
                  addConflict(conflicts, u, scanNode);
                }
              });
            });
            scanPos = i + 1;
            k0 = k1;
          }
        });
        return layer;
      }
      layering.length && layering.reduce(visitLayer);
      return conflicts;
    }
    function findType2Conflicts(g, layering) {
      let conflicts = {};
      function scan(south, southPos, southEnd, prevNorthBorder, nextNorthBorder) {
        let v;
        util.range(southPos, southEnd).forEach((i) => {
          v = south[i];
          if (g.node(v).dummy) {
            g.predecessors(v).forEach((u) => {
              let uNode = g.node(u);
              if (uNode.dummy && (uNode.order < prevNorthBorder || uNode.order > nextNorthBorder)) {
                addConflict(conflicts, u, v);
              }
            });
          }
        });
      }
      function visitLayer(north, south) {
        let prevNorthPos = -1, nextNorthPos, southPos = 0;
        south.forEach((v, southLookahead) => {
          if (g.node(v).dummy === "border") {
            let predecessors = g.predecessors(v);
            if (predecessors.length) {
              nextNorthPos = g.node(predecessors[0]).order;
              scan(south, southPos, southLookahead, prevNorthPos, nextNorthPos);
              southPos = southLookahead;
              prevNorthPos = nextNorthPos;
            }
          }
          scan(south, southPos, south.length, nextNorthPos, north.length);
        });
        return south;
      }
      layering.length && layering.reduce(visitLayer);
      return conflicts;
    }
    function findOtherInnerSegmentNode(g, v) {
      if (g.node(v).dummy) {
        return g.predecessors(v).find((u) => g.node(u).dummy);
      }
    }
    function addConflict(conflicts, v, w) {
      if (v > w) {
        let tmp = v;
        v = w;
        w = tmp;
      }
      let conflictsV = conflicts[v];
      if (!conflictsV) {
        conflicts[v] = conflictsV = {};
      }
      conflictsV[w] = true;
    }
    function hasConflict(conflicts, v, w) {
      if (v > w) {
        let tmp = v;
        v = w;
        w = tmp;
      }
      return !!conflicts[v] && Object.hasOwn(conflicts[v], w);
    }
    function verticalAlignment(g, layering, conflicts, neighborFn) {
      let root = {}, align = {}, pos = {};
      layering.forEach((layer) => {
        layer.forEach((v, order2) => {
          root[v] = v;
          align[v] = v;
          pos[v] = order2;
        });
      });
      layering.forEach((layer) => {
        let prevIdx = -1;
        layer.forEach((v) => {
          let ws = neighborFn(v);
          if (ws.length) {
            ws = ws.sort((a, b) => pos[a] - pos[b]);
            let mp = (ws.length - 1) / 2;
            for (let i = Math.floor(mp), il = Math.ceil(mp); i <= il; ++i) {
              let w = ws[i];
              if (align[v] === v && prevIdx < pos[w] && !hasConflict(conflicts, v, w)) {
                align[w] = v;
                align[v] = root[v] = root[w];
                prevIdx = pos[w];
              }
            }
          }
        });
      });
      return { root, align };
    }
    function horizontalCompaction(g, layering, root, align, reverseSep) {
      let xs = {}, blockG = buildBlockGraph(g, layering, root, reverseSep), borderType = reverseSep ? "borderLeft" : "borderRight";
      function iterate(setXsFunc, nextNodesFunc) {
        let stack = blockG.nodes();
        let elem = stack.pop();
        let visited = {};
        while (elem) {
          if (visited[elem]) {
            setXsFunc(elem);
          } else {
            visited[elem] = true;
            stack.push(elem);
            stack = stack.concat(nextNodesFunc(elem));
          }
          elem = stack.pop();
        }
      }
      function pass1(elem) {
        xs[elem] = blockG.inEdges(elem).reduce((acc, e) => {
          return Math.max(acc, xs[e.v] + blockG.edge(e));
        }, 0);
      }
      function pass2(elem) {
        let min = blockG.outEdges(elem).reduce((acc, e) => {
          return Math.min(acc, xs[e.w] - blockG.edge(e));
        }, Number.POSITIVE_INFINITY);
        let node = g.node(elem);
        if (min !== Number.POSITIVE_INFINITY && node.borderType !== borderType) {
          xs[elem] = Math.max(xs[elem], min);
        }
      }
      iterate(pass1, blockG.predecessors.bind(blockG));
      iterate(pass2, blockG.successors.bind(blockG));
      Object.keys(align).forEach((v) => xs[v] = xs[root[v]]);
      return xs;
    }
    function buildBlockGraph(g, layering, root, reverseSep) {
      let blockGraph = new Graph(), graphLabel = g.graph(), sepFn = sep(graphLabel.nodesep, graphLabel.edgesep, reverseSep);
      layering.forEach((layer) => {
        let u;
        layer.forEach((v) => {
          let vRoot = root[v];
          blockGraph.setNode(vRoot);
          if (u) {
            var uRoot = root[u], prevMax = blockGraph.edge(uRoot, vRoot);
            blockGraph.setEdge(uRoot, vRoot, Math.max(sepFn(g, v, u), prevMax || 0));
          }
          u = v;
        });
      });
      return blockGraph;
    }
    function findSmallestWidthAlignment(g, xss) {
      return Object.values(xss).reduce((currentMinAndXs, xs) => {
        let max = Number.NEGATIVE_INFINITY;
        let min = Number.POSITIVE_INFINITY;
        Object.entries(xs).forEach(([v, x]) => {
          let halfWidth = width2(g, v) / 2;
          max = Math.max(x + halfWidth, max);
          min = Math.min(x - halfWidth, min);
        });
        const newMin = max - min;
        if (newMin < currentMinAndXs[0]) {
          currentMinAndXs = [newMin, xs];
        }
        return currentMinAndXs;
      }, [Number.POSITIVE_INFINITY, null])[1];
    }
    function alignCoordinates(xss, alignTo) {
      let alignToVals = Object.values(alignTo), alignToMin = util.applyWithChunking(Math.min, alignToVals), alignToMax = util.applyWithChunking(Math.max, alignToVals);
      ["u", "d"].forEach((vert) => {
        ["l", "r"].forEach((horiz) => {
          let alignment = vert + horiz, xs = xss[alignment];
          if (xs === alignTo) return;
          let xsVals = Object.values(xs);
          let delta = alignToMin - util.applyWithChunking(Math.min, xsVals);
          if (horiz !== "l") {
            delta = alignToMax - util.applyWithChunking(Math.max, xsVals);
          }
          if (delta) {
            xss[alignment] = util.mapValues(xs, (x) => x + delta);
          }
        });
      });
    }
    function balance(xss, align) {
      return util.mapValues(xss.ul, (num, v) => {
        if (align) {
          return xss[align.toLowerCase()][v];
        } else {
          let xs = Object.values(xss).map((xs2) => xs2[v]).sort((a, b) => a - b);
          return (xs[1] + xs[2]) / 2;
        }
      });
    }
    function positionX(g) {
      let layering = util.buildLayerMatrix(g);
      let conflicts = Object.assign(
        findType1Conflicts(g, layering),
        findType2Conflicts(g, layering)
      );
      let xss = {};
      let adjustedLayering;
      ["u", "d"].forEach((vert) => {
        adjustedLayering = vert === "u" ? layering : Object.values(layering).reverse();
        ["l", "r"].forEach((horiz) => {
          if (horiz === "r") {
            adjustedLayering = adjustedLayering.map((inner) => {
              return Object.values(inner).reverse();
            });
          }
          let neighborFn = (vert === "u" ? g.predecessors : g.successors).bind(g);
          let align = verticalAlignment(g, adjustedLayering, conflicts, neighborFn);
          let xs = horizontalCompaction(
            g,
            adjustedLayering,
            align.root,
            align.align,
            horiz === "r"
          );
          if (horiz === "r") {
            xs = util.mapValues(xs, (x) => -x);
          }
          xss[vert + horiz] = xs;
        });
      });
      let smallestWidth = findSmallestWidthAlignment(g, xss);
      alignCoordinates(xss, smallestWidth);
      return balance(xss, g.graph().align);
    }
    function sep(nodeSep, edgeSep, reverseSep) {
      return (g, v, w) => {
        let vLabel = g.node(v);
        let wLabel = g.node(w);
        let sum = 0;
        let delta;
        sum += vLabel.width / 2;
        if (Object.hasOwn(vLabel, "labelpos")) {
          switch (vLabel.labelpos.toLowerCase()) {
            case "l":
              delta = -vLabel.width / 2;
              break;
            case "r":
              delta = vLabel.width / 2;
              break;
          }
        }
        if (delta) {
          sum += reverseSep ? delta : -delta;
        }
        delta = 0;
        sum += (vLabel.dummy ? edgeSep : nodeSep) / 2;
        sum += (wLabel.dummy ? edgeSep : nodeSep) / 2;
        sum += wLabel.width / 2;
        if (Object.hasOwn(wLabel, "labelpos")) {
          switch (wLabel.labelpos.toLowerCase()) {
            case "l":
              delta = wLabel.width / 2;
              break;
            case "r":
              delta = -wLabel.width / 2;
              break;
          }
        }
        if (delta) {
          sum += reverseSep ? delta : -delta;
        }
        delta = 0;
        return sum;
      };
    }
    function width2(g, v) {
      return g.node(v).width;
    }
  }
});

// ../../node_modules/.pnpm/@dagrejs+dagre@1.1.8/node_modules/@dagrejs/dagre/lib/position/index.js
var require_position = __commonJS({
  "../../node_modules/.pnpm/@dagrejs+dagre@1.1.8/node_modules/@dagrejs/dagre/lib/position/index.js"(exports, module) {
    "use strict";
    var util = require_util();
    var positionX = require_bk().positionX;
    module.exports = position;
    function position(g) {
      g = util.asNonCompoundGraph(g);
      positionY(g);
      Object.entries(positionX(g)).forEach(([v, x]) => g.node(v).x = x);
    }
    function positionY(g) {
      let layering = util.buildLayerMatrix(g);
      let rankSep = g.graph().ranksep;
      let prevY = 0;
      layering.forEach((layer) => {
        const maxHeight = layer.reduce((acc, v) => {
          const height = g.node(v).height;
          if (acc > height) {
            return acc;
          } else {
            return height;
          }
        }, 0);
        layer.forEach((v) => g.node(v).y = prevY + maxHeight / 2);
        prevY += maxHeight + rankSep;
      });
    }
  }
});

// ../../node_modules/.pnpm/@dagrejs+dagre@1.1.8/node_modules/@dagrejs/dagre/lib/layout.js
var require_layout = __commonJS({
  "../../node_modules/.pnpm/@dagrejs+dagre@1.1.8/node_modules/@dagrejs/dagre/lib/layout.js"(exports, module) {
    "use strict";
    var acyclic = require_acyclic();
    var normalize = require_normalize();
    var rank = require_rank();
    var normalizeRanks = require_util().normalizeRanks;
    var parentDummyChains = require_parent_dummy_chains();
    var removeEmptyRanks = require_util().removeEmptyRanks;
    var nestingGraph = require_nesting_graph();
    var addBorderSegments = require_add_border_segments();
    var coordinateSystem = require_coordinate_system();
    var order2 = require_order();
    var position = require_position();
    var util = require_util();
    var Graph = require_graphlib().Graph;
    module.exports = layout;
    function layout(g, opts) {
      let time = opts && opts.debugTiming ? util.time : util.notime;
      time("layout", () => {
        let layoutGraph = time("  buildLayoutGraph", () => buildLayoutGraph(g));
        time("  runLayout", () => runLayout(layoutGraph, time, opts));
        time("  updateInputGraph", () => updateInputGraph(g, layoutGraph));
      });
    }
    function runLayout(g, time, opts) {
      time("    makeSpaceForEdgeLabels", () => makeSpaceForEdgeLabels(g));
      time("    removeSelfEdges", () => removeSelfEdges(g));
      time("    acyclic", () => acyclic.run(g));
      time("    nestingGraph.run", () => nestingGraph.run(g));
      time("    rank", () => rank(util.asNonCompoundGraph(g)));
      time("    injectEdgeLabelProxies", () => injectEdgeLabelProxies(g));
      time("    removeEmptyRanks", () => removeEmptyRanks(g));
      time("    nestingGraph.cleanup", () => nestingGraph.cleanup(g));
      time("    normalizeRanks", () => normalizeRanks(g));
      time("    assignRankMinMax", () => assignRankMinMax(g));
      time("    removeEdgeLabelProxies", () => removeEdgeLabelProxies(g));
      time("    normalize.run", () => normalize.run(g));
      time("    parentDummyChains", () => parentDummyChains(g));
      time("    addBorderSegments", () => addBorderSegments(g));
      time("    order", () => order2(g, opts));
      time("    insertSelfEdges", () => insertSelfEdges(g));
      time("    adjustCoordinateSystem", () => coordinateSystem.adjust(g));
      time("    position", () => position(g));
      time("    positionSelfEdges", () => positionSelfEdges(g));
      time("    removeBorderNodes", () => removeBorderNodes(g));
      time("    normalize.undo", () => normalize.undo(g));
      time("    fixupEdgeLabelCoords", () => fixupEdgeLabelCoords(g));
      time("    undoCoordinateSystem", () => coordinateSystem.undo(g));
      time("    translateGraph", () => translateGraph(g));
      time("    assignNodeIntersects", () => assignNodeIntersects(g));
      time("    reversePoints", () => reversePointsForReversedEdges(g));
      time("    acyclic.undo", () => acyclic.undo(g));
    }
    function updateInputGraph(inputGraph, layoutGraph) {
      inputGraph.nodes().forEach((v) => {
        let inputLabel = inputGraph.node(v);
        let layoutLabel = layoutGraph.node(v);
        if (inputLabel) {
          inputLabel.x = layoutLabel.x;
          inputLabel.y = layoutLabel.y;
          inputLabel.rank = layoutLabel.rank;
          if (layoutGraph.children(v).length) {
            inputLabel.width = layoutLabel.width;
            inputLabel.height = layoutLabel.height;
          }
        }
      });
      inputGraph.edges().forEach((e) => {
        let inputLabel = inputGraph.edge(e);
        let layoutLabel = layoutGraph.edge(e);
        inputLabel.points = layoutLabel.points;
        if (Object.hasOwn(layoutLabel, "x")) {
          inputLabel.x = layoutLabel.x;
          inputLabel.y = layoutLabel.y;
        }
      });
      inputGraph.graph().width = layoutGraph.graph().width;
      inputGraph.graph().height = layoutGraph.graph().height;
    }
    var graphNumAttrs = ["nodesep", "edgesep", "ranksep", "marginx", "marginy"];
    var graphDefaults = { ranksep: 50, edgesep: 20, nodesep: 50, rankdir: "tb" };
    var graphAttrs = ["acyclicer", "ranker", "rankdir", "align"];
    var nodeNumAttrs = ["width", "height", "rank"];
    var nodeDefaults = { width: 0, height: 0 };
    var edgeNumAttrs = ["minlen", "weight", "width", "height", "labeloffset"];
    var edgeDefaults = {
      minlen: 1,
      weight: 1,
      width: 0,
      height: 0,
      labeloffset: 10,
      labelpos: "r"
    };
    var edgeAttrs = ["labelpos"];
    function buildLayoutGraph(inputGraph) {
      let g = new Graph({ multigraph: true, compound: true });
      let graph = canonicalize(inputGraph.graph());
      g.setGraph(Object.assign(
        {},
        graphDefaults,
        selectNumberAttrs(graph, graphNumAttrs),
        util.pick(graph, graphAttrs)
      ));
      inputGraph.nodes().forEach((v) => {
        let node = canonicalize(inputGraph.node(v));
        const newNode = selectNumberAttrs(node, nodeNumAttrs);
        Object.keys(nodeDefaults).forEach((k) => {
          if (newNode[k] === void 0) {
            newNode[k] = nodeDefaults[k];
          }
        });
        g.setNode(v, newNode);
        g.setParent(v, inputGraph.parent(v));
      });
      inputGraph.edges().forEach((e) => {
        let edge = canonicalize(inputGraph.edge(e));
        g.setEdge(e, Object.assign(
          {},
          edgeDefaults,
          selectNumberAttrs(edge, edgeNumAttrs),
          util.pick(edge, edgeAttrs)
        ));
      });
      return g;
    }
    function makeSpaceForEdgeLabels(g) {
      let graph = g.graph();
      graph.ranksep /= 2;
      g.edges().forEach((e) => {
        let edge = g.edge(e);
        edge.minlen *= 2;
        if (edge.labelpos.toLowerCase() !== "c") {
          if (graph.rankdir === "TB" || graph.rankdir === "BT") {
            edge.width += edge.labeloffset;
          } else {
            edge.height += edge.labeloffset;
          }
        }
      });
    }
    function injectEdgeLabelProxies(g) {
      g.edges().forEach((e) => {
        let edge = g.edge(e);
        if (edge.width && edge.height) {
          let v = g.node(e.v);
          let w = g.node(e.w);
          let label = { rank: (w.rank - v.rank) / 2 + v.rank, e };
          util.addDummyNode(g, "edge-proxy", label, "_ep");
        }
      });
    }
    function assignRankMinMax(g) {
      let maxRank = 0;
      g.nodes().forEach((v) => {
        let node = g.node(v);
        if (node.borderTop) {
          node.minRank = g.node(node.borderTop).rank;
          node.maxRank = g.node(node.borderBottom).rank;
          maxRank = Math.max(maxRank, node.maxRank);
        }
      });
      g.graph().maxRank = maxRank;
    }
    function removeEdgeLabelProxies(g) {
      g.nodes().forEach((v) => {
        let node = g.node(v);
        if (node.dummy === "edge-proxy") {
          g.edge(node.e).labelRank = node.rank;
          g.removeNode(v);
        }
      });
    }
    function translateGraph(g) {
      let minX = Number.POSITIVE_INFINITY;
      let maxX = 0;
      let minY = Number.POSITIVE_INFINITY;
      let maxY = 0;
      let graphLabel = g.graph();
      let marginX = graphLabel.marginx || 0;
      let marginY = graphLabel.marginy || 0;
      function getExtremes(attrs) {
        let x = attrs.x;
        let y = attrs.y;
        let w = attrs.width;
        let h = attrs.height;
        minX = Math.min(minX, x - w / 2);
        maxX = Math.max(maxX, x + w / 2);
        minY = Math.min(minY, y - h / 2);
        maxY = Math.max(maxY, y + h / 2);
      }
      g.nodes().forEach((v) => getExtremes(g.node(v)));
      g.edges().forEach((e) => {
        let edge = g.edge(e);
        if (Object.hasOwn(edge, "x")) {
          getExtremes(edge);
        }
      });
      minX -= marginX;
      minY -= marginY;
      g.nodes().forEach((v) => {
        let node = g.node(v);
        node.x -= minX;
        node.y -= minY;
      });
      g.edges().forEach((e) => {
        let edge = g.edge(e);
        edge.points.forEach((p) => {
          p.x -= minX;
          p.y -= minY;
        });
        if (Object.hasOwn(edge, "x")) {
          edge.x -= minX;
        }
        if (Object.hasOwn(edge, "y")) {
          edge.y -= minY;
        }
      });
      graphLabel.width = maxX - minX + marginX;
      graphLabel.height = maxY - minY + marginY;
    }
    function assignNodeIntersects(g) {
      g.edges().forEach((e) => {
        let edge = g.edge(e);
        let nodeV = g.node(e.v);
        let nodeW = g.node(e.w);
        let p1, p2;
        if (!edge.points) {
          edge.points = [];
          p1 = nodeW;
          p2 = nodeV;
        } else {
          p1 = edge.points[0];
          p2 = edge.points[edge.points.length - 1];
        }
        edge.points.unshift(util.intersectRect(nodeV, p1));
        edge.points.push(util.intersectRect(nodeW, p2));
      });
    }
    function fixupEdgeLabelCoords(g) {
      g.edges().forEach((e) => {
        let edge = g.edge(e);
        if (Object.hasOwn(edge, "x")) {
          if (edge.labelpos === "l" || edge.labelpos === "r") {
            edge.width -= edge.labeloffset;
          }
          switch (edge.labelpos) {
            case "l":
              edge.x -= edge.width / 2 + edge.labeloffset;
              break;
            case "r":
              edge.x += edge.width / 2 + edge.labeloffset;
              break;
          }
        }
      });
    }
    function reversePointsForReversedEdges(g) {
      g.edges().forEach((e) => {
        let edge = g.edge(e);
        if (edge.reversed) {
          edge.points.reverse();
        }
      });
    }
    function removeBorderNodes(g) {
      g.nodes().forEach((v) => {
        if (g.children(v).length) {
          let node = g.node(v);
          let t = g.node(node.borderTop);
          let b = g.node(node.borderBottom);
          let l = g.node(node.borderLeft[node.borderLeft.length - 1]);
          let r = g.node(node.borderRight[node.borderRight.length - 1]);
          node.width = Math.abs(r.x - l.x);
          node.height = Math.abs(b.y - t.y);
          node.x = l.x + node.width / 2;
          node.y = t.y + node.height / 2;
        }
      });
      g.nodes().forEach((v) => {
        if (g.node(v).dummy === "border") {
          g.removeNode(v);
        }
      });
    }
    function removeSelfEdges(g) {
      g.edges().forEach((e) => {
        if (e.v === e.w) {
          var node = g.node(e.v);
          if (!node.selfEdges) {
            node.selfEdges = [];
          }
          node.selfEdges.push({ e, label: g.edge(e) });
          g.removeEdge(e);
        }
      });
    }
    function insertSelfEdges(g) {
      var layers = util.buildLayerMatrix(g);
      layers.forEach((layer) => {
        var orderShift = 0;
        layer.forEach((v, i) => {
          var node = g.node(v);
          node.order = i + orderShift;
          (node.selfEdges || []).forEach((selfEdge) => {
            util.addDummyNode(g, "selfedge", {
              width: selfEdge.label.width,
              height: selfEdge.label.height,
              rank: node.rank,
              order: i + ++orderShift,
              e: selfEdge.e,
              label: selfEdge.label
            }, "_se");
          });
          delete node.selfEdges;
        });
      });
    }
    function positionSelfEdges(g) {
      g.nodes().forEach((v) => {
        var node = g.node(v);
        if (node.dummy === "selfedge") {
          var selfNode = g.node(node.e.v);
          var x = selfNode.x + selfNode.width / 2;
          var y = selfNode.y;
          var dx = node.x - x;
          var dy = selfNode.height / 2;
          g.setEdge(node.e, node.label);
          g.removeNode(v);
          node.label.points = [
            { x: x + 2 * dx / 3, y: y - dy },
            { x: x + 5 * dx / 6, y: y - dy },
            { x: x + dx, y },
            { x: x + 5 * dx / 6, y: y + dy },
            { x: x + 2 * dx / 3, y: y + dy }
          ];
          node.label.x = node.x;
          node.label.y = node.y;
        }
      });
    }
    function selectNumberAttrs(obj, attrs) {
      return util.mapValues(util.pick(obj, attrs), Number);
    }
    function canonicalize(attrs) {
      var newAttrs = {};
      if (attrs) {
        Object.entries(attrs).forEach(([k, v]) => {
          if (typeof k === "string") {
            k = k.toLowerCase();
          }
          newAttrs[k] = v;
        });
      }
      return newAttrs;
    }
  }
});

// ../../node_modules/.pnpm/@dagrejs+dagre@1.1.8/node_modules/@dagrejs/dagre/lib/debug.js
var require_debug = __commonJS({
  "../../node_modules/.pnpm/@dagrejs+dagre@1.1.8/node_modules/@dagrejs/dagre/lib/debug.js"(exports, module) {
    var util = require_util();
    var Graph = require_graphlib().Graph;
    module.exports = {
      debugOrdering
    };
    function debugOrdering(g) {
      let layerMatrix = util.buildLayerMatrix(g);
      let h = new Graph({ compound: true, multigraph: true }).setGraph({});
      g.nodes().forEach((v) => {
        h.setNode(v, { label: v });
        h.setParent(v, "layer" + g.node(v).rank);
      });
      g.edges().forEach((e) => h.setEdge(e.v, e.w, {}, e.name));
      layerMatrix.forEach((layer, i) => {
        let layerV = "layer" + i;
        h.setNode(layerV, { rank: "same" });
        layer.reduce((u, v) => {
          h.setEdge(u, v, { style: "invis" });
          return v;
        });
      });
      return h;
    }
  }
});

// ../../node_modules/.pnpm/@dagrejs+dagre@1.1.8/node_modules/@dagrejs/dagre/lib/version.js
var require_version2 = __commonJS({
  "../../node_modules/.pnpm/@dagrejs+dagre@1.1.8/node_modules/@dagrejs/dagre/lib/version.js"(exports, module) {
    module.exports = "1.1.8";
  }
});

// ../../node_modules/.pnpm/@dagrejs+dagre@1.1.8/node_modules/@dagrejs/dagre/index.js
var require_dagre = __commonJS({
  "../../node_modules/.pnpm/@dagrejs+dagre@1.1.8/node_modules/@dagrejs/dagre/index.js"(exports, module) {
    module.exports = {
      graphlib: require_graphlib(),
      layout: require_layout(),
      debug: require_debug(),
      util: {
        time: require_util().time,
        notime: require_util().notime
      },
      version: require_version2()
    };
  }
});

// src/draw/drawCli.ts
import { readFileSync, writeFileSync } from "node:fs";

// ../math/dist/point.js
function rotate(p, center, angle) {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const dx = p.x - center.x;
  const dy = p.y - center.y;
  return {
    x: center.x + dx * cos - dy * sin,
    y: center.y + dx * sin + dy * cos
  };
}

// ../math/dist/turned.js
var middleOf = (el) => ({ x: el.x + el.width / 2, y: el.y + el.height / 2 });
function turnedBack(el, x, y) {
  if (!el.angle)
    return [x, y];
  const at = rotate({ x, y }, middleOf(el), -el.angle);
  return [at.x, at.y];
}
function onCanvas(el, { x, y }) {
  const at = { x: el.x + x, y: el.y + y };
  return el.angle ? rotate(at, middleOf(el), el.angle) : at;
}
function placedOn(el, { x, y, width: width2, height }) {
  const middle = onCanvas(el, { x: x + width2 / 2, y: y + height / 2 });
  return { x: middle.x - width2 / 2, y: middle.y - height / 2, width: width2, height };
}

// ../math/dist/elbow.js
var EDGE_SLACK = 1e-6;
function getConnectionSide(px, py, x, y, width2, height) {
  const outX = px < x - EDGE_SLACK ? "left" : px > x + width2 + EDGE_SLACK ? "right" : null;
  const outY = py < y - EDGE_SLACK ? "top" : py > y + height + EDGE_SLACK ? "bottom" : null;
  if (outX && !outY)
    return outX;
  if (outY && !outX)
    return outY;
  const w = Math.max(width2, EDGE_SLACK);
  const h = Math.max(height, EDGE_SLACK);
  const distTop = Math.abs(py - y) / h;
  const distBottom = Math.abs(py - (y + height)) / h;
  const distLeft = Math.abs(px - x) / w;
  const distRight = Math.abs(px - (x + width2)) / w;
  const min = Math.min(distTop, distBottom, distLeft, distRight);
  if (min === distTop)
    return "top";
  if (min === distBottom)
    return "bottom";
  if (min === distLeft)
    return "left";
  return "right";
}
function facingSides(a, b) {
  const gapX = Math.max(b.x - (a.x + a.width), a.x - (b.x + b.width));
  const gapY = Math.max(b.y - (a.y + a.height), a.y - (b.y + b.height));
  const acx = a.x + a.width / 2;
  const acy = a.y + a.height / 2;
  const bcx = b.x + b.width / 2;
  const bcy = b.y + b.height / 2;
  if (gapX >= gapY)
    return bcx >= acx ? ["right", "left"] : ["left", "right"];
  return bcy >= acy ? ["bottom", "top"] : ["top", "bottom"];
}
function openSides(a, b, others) {
  const [leaving, arriving] = facingSides(a, b);
  const centre = (box) => [box.x + box.width / 2, box.y + box.height / 2];
  const within = (box, [x, y]) => x > box.x && x < box.x + box.width && y > box.y && y < box.y + box.height;
  const boxes = Array.from(others);
  const isShut = (box, side) => {
    const [mx, my] = sideMidpoint(box, side);
    const [ox, oy] = sideMidpoint(box, side, 2 * MARGIN - 1);
    const [px, py] = isVertical(side) ? [4, 0] : [0, 4];
    const [x0, x1] = [Math.min(mx, ox) - px, Math.max(mx, ox) + px];
    const [y0, y1] = [Math.min(my, oy) - py, Math.max(my, oy) + py];
    return boxes.some((o) => o !== a && o !== b && o.x < x1 && o.x + o.width > x0 && o.y < y1 && o.y + o.height > y0 && !within(o, centre(box)) && !within(box, centre(o)));
  };
  const open = (box, other, facing) => {
    if (box.width <= 0 || box.height <= 0 || !isShut(box, facing))
      return facing;
    const [[bx, by], [ox, oy]] = [centre(box), centre(other)];
    const beside = isVertical(facing) ? ox < bx ? ["left", "right"] : ["right", "left"] : oy < by ? ["top", "bottom"] : ["bottom", "top"];
    return beside.find((side) => !isShut(box, side)) ?? facing;
  };
  return [open(a, b, leaving), open(b, a, arriving)];
}
var OUTWARD = {
  left: [-1, 0],
  right: [1, 0],
  top: [0, -1],
  bottom: [0, 1]
};
function anchorSide(anchor) {
  return getConnectionSide(anchor[0], anchor[1], 0, 0, 1, 1);
}
function anchorPoint(box, anchor, gap = 0) {
  let x = box.x + anchor[0] * box.width;
  let y = box.y + anchor[1] * box.height;
  switch (anchorSide(anchor)) {
    case "top":
      y -= gap;
      break;
    case "bottom":
      y += gap;
      break;
    case "left":
      x -= gap;
      break;
    default:
      x += gap;
  }
  return [x, y];
}
function sideMidpoint(box, side, gap = 0) {
  switch (side) {
    case "top":
      return [box.x + box.width / 2, box.y - gap];
    case "bottom":
      return [box.x + box.width / 2, box.y + box.height + gap];
    case "left":
      return [box.x - gap, box.y + box.height / 2];
    default:
      return [box.x + box.width + gap, box.y + box.height / 2];
  }
}
var MARGIN = 20;
var CLOSE = 9;
var NEARER = 14;
var ALIGN_THRESHOLD = 5;
function calculateElbowRoute(start, end, startDir, endDir) {
  const dx = end[0] - start[0];
  const dy = end[1] - start[1];
  if (Math.abs(dx) < ALIGN_THRESHOLD && Math.abs(dy) < ALIGN_THRESHOLD) {
    return [start, end];
  }
  if (Math.abs(dx) < ALIGN_THRESHOLD) {
    return [start, end];
  }
  if (Math.abs(dy) < ALIGN_THRESHOLD) {
    return [start, end];
  }
  if (startDir && endDir) {
    return routeBothDirections(start, end, startDir, endDir);
  }
  if (startDir) {
    return routeStartDirection(start, end, startDir);
  }
  if (endDir) {
    return routeEndDirection(start, end, endDir);
  }
  if (Math.abs(dx) > Math.abs(dy)) {
    const midX = start[0] + dx / 2;
    return [start, [midX, start[1]], [midX, end[1]], end];
  } else {
    const midY = start[1] + dy / 2;
    return [start, [start[0], midY], [end[0], midY], end];
  }
}
var BEND_COST = 60;
var OFF_CENTRE_COST = 1e-4;
var DIRS = [
  [1, 0],
  // right
  [0, 1],
  // down
  [-1, 0],
  // left
  [0, -1]
  // up
];
var DIR_OF_SIDE = { right: 0, bottom: 1, left: 2, top: 3 };
var ELBOW_OBSTACLE_REACH = 160;
var OBSTACLE_REACH = ELBOW_OBSTACLE_REACH;
var overlaps = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
var LABEL_GAP = 20;
var sideOf = ([x, y], box) => getConnectionSide(x, y, box.x, box.y, box.width, box.height);
var MAX_OBSTACLES = 24;
var MOST_LOOKS = 12;
function routeElbow(start, end, startBox, endBox, obstacles = [], lane = 0, label = 0, turns) {
  if (canTurn(turns) && !lane && startBox && endBox) {
    const laid = turnedAt(start, end, startBox, endBox, obstacles, turns);
    if (laid && turns.length === 1)
      return laid;
    const own = laid && routeElbow(start, end, startBox, endBox, obstacles, lane, label);
    if (own)
      return own.length > 4 ? laid : own;
  }
  const aside = startBox && endBox && label / 2 + LABEL_GAP - MARGIN;
  if (aside && aside > 0) {
    const side = sideOf(start, startBox);
    const by = side === "left" ? -aside : aside;
    const reaching = ({ x, y, width: width2, height }) => ({
      x: x + Math.min(0, by),
      y,
      width: width2 + aside,
      height
    });
    const boxes = [reaching(startBox), reaching(endBox)];
    const room2 = !obstacles.some((o) => boxes.some((b) => overlaps(b, o)) && !overlaps(startBox, o) && !overlaps(endBox, o));
    if (room2 && !isVertical(side) && side === sideOf(end, endBox)) {
      const [from, to] = [start, end].map(([x, y]) => [x + by, y]);
      const route2 = routeElbow(from, to, boxes[0], boxes[1], obstacles, lane);
      const out = Math.max(...route2.map(([x]) => Math.abs(x - from[0])));
      if (out <= Math.abs(to[0] - from[0]) + MARGIN + 1)
        return [start, ...route2.slice(1, -1), end];
    }
  }
  if (lane && startBox && endBox)
    return laneRoute(start, end, startBox, endBox, obstacles, lane);
  const startDir = startBox ? sideOf(start, startBox) : null;
  const endDir = endBox ? sideOf(end, endBox) : null;
  const joined2 = [startBox, endBox].filter((b) => !!b);
  const atSide = startDir ? stepOut(start, startDir, startBox, 0) : start;
  const toSide = endDir ? stepOut(end, endDir, endBox, 0) : end;
  const room = startDir && endDir ? roomBetween(atSide, startDir, toSide, endDir) : null;
  const usual2 = room === null ? MARGIN : Math.min(MARGIN, room / 2);
  const around = (margin, most) => {
    const from = startDir ? stepOut(start, startDir, startBox, margin) : start;
    const to = endDir ? stepOut(end, endDir, endBox, margin) : end;
    const counts = inTheWayOf(from, to, joined2, margin - 1);
    const others = nearestTo(from, to, obstacles.filter(counts), most);
    const route2 = (past) => routeAroundBoxes(start, from, startDir, end, to, endDir, [...joined2, ...past], margin);
    let way = others.length > 0 ? route2(others) : null;
    for (let look = 0; way && look < MOST_LOOKS; look++) {
      const seen = new Set(others);
      const hit = obstacles.filter((b) => !seen.has(b) && counts(b) && runsThrough(way, joined2, [b]));
      if (hit.length === 0)
        break;
      others.push(...hit);
      const next = route2(others);
      if (!next)
        break;
      way = next;
    }
    return way ?? (margin === usual2 ? route2([]) : null);
  };
  const route = around(usual2, MAX_OBSTACLES) ?? calculateElbowRoute(start, end, startDir, endDir);
  const blocked = runsThrough(route, joined2, obstacles);
  const isClear = (way, by) => {
    const near = obstacles.map((b) => padded(b, by));
    const others = near.filter((b) => !holds(b, start) && !holds(b, end));
    return !runsThrough(way, joined2, others);
  };
  if (route.length > 2 && isLevel(start, end, startDir, endDir)) {
    if (isClear([start, end], PASSING))
      return [start, end];
  }
  if (route.length > 4 && room !== null) {
    const halfway = halfwayAcross(start, end, startDir);
    if (isClear(halfway, CLOSE))
      return halfway;
  }
  if (!blocked && routeCost(route) <= routeCost([start, end]) + DETOUR)
    return route;
  if (!blocked) {
    const margin = room === null ? NEARER : CLOSE;
    const nearer = usual2 > margin ? around(margin, MAX_OBSTACLES) : null;
    const shorter = nearer && routeCost(nearer) + DETOUR < routeCost(route);
    return shorter && !runsThrough(nearer, joined2, obstacles) ? nearer : route;
  }
  const close = around(Math.min(CLOSE, usual2), MAX_OBSTACLES * 2);
  return close && !runsThrough(close, joined2, obstacles) ? close : route;
}
function isLevel(start, end, leaves, arrives) {
  const [dx, dy] = [end[0] - start[0], end[1] - start[1]];
  if (Math.min(Math.abs(dx), Math.abs(dy)) > 0.5)
    return false;
  const along = ([x, y]) => x * dx + y * dy;
  return (!leaves || along(OUTWARD[leaves]) > 0) && (!arrives || along(OUTWARD[arrives]) < 0);
}
var holds = (b, [x, y]) => x > b.x && x < b.x + b.width && y > b.y && y < b.y + b.height;
var padded = ({ x, y, width: width2, height }, by) => ({
  x: x - by,
  y: y - by,
  width: width2 + 2 * by,
  height: height + 2 * by
});
var DETOUR = 80;
function routeCost(route) {
  let length = Math.max(0, route.length - 4) * BEND_COST;
  for (let i = 1; i < route.length; i++) {
    length += Math.abs(route[i][0] - route[i - 1][0]) + Math.abs(route[i][1] - route[i - 1][1]);
  }
  return length;
}
var PASSING = 6;
function runsThrough(route, joined2, obstacles) {
  return obstacles.some((b) => {
    if (b.width <= 0 || b.height <= 0 || joined2.some((j) => j === b || overlaps(j, b)))
      return false;
    return route.slice(1).some(([qx, qy], i) => {
      const [px, py] = route[i];
      return Math.max(px, qx) > b.x && Math.min(px, qx) < b.x + b.width && Math.max(py, qy) > b.y && Math.min(py, qy) < b.y + b.height;
    });
  });
}
var MOST_TURNS = 99;
var canTurn = (turns) => Array.isArray(turns) && turns.length > 0 && turns.length <= MOST_TURNS && turns.every((t) => Number.isFinite(t));
function turnedAt(start, end, startBox, endBox, obstacles, turns) {
  const side = sideOf(start, startBox);
  const other = sideOf(end, endBox);
  const [nx, ny] = OUTWARD[side];
  const [mx, my] = OUTWARD[other];
  if (nx + mx !== 0 || ny + my !== 0)
    return null;
  const over = (end[0] - start[0]) * nx + (end[1] - start[1]) * ny;
  if (over < 2 * PASSING)
    return null;
  if (turns.length % 2 === 0)
    return null;
  const down = isVertical(side);
  const at = (along, across2) => {
    const by = Math.min(over - PASSING, Math.max(PASSING, over * along));
    return down ? [across2, start[1] + by * ny] : [start[0] + by * nx, across2];
  };
  const [from, to] = down ? [start[0], end[0]] : [start[1], end[1]];
  const route = [start];
  let across = from;
  for (let k = 0; k < turns.length; k += 2) {
    if (k > 0 && turns[k] <= turns[k - 2])
      return null;
    route.push(at(turns[k], across));
    across = k + 1 < turns.length ? (from + to) / 2 + turns[k + 1] : to;
    route.push(at(turns[k], across));
  }
  route.push(end);
  const blocked = obstacles.some((b) => {
    if (b.width <= 0 || b.height <= 0 || overlaps(b, startBox) || overlaps(b, endBox))
      return false;
    const [x0, y0] = [b.x - PASSING, b.y - PASSING];
    const [x1, y1] = [b.x + b.width + PASSING, b.y + b.height + PASSING];
    return route.slice(1).some(([qx, qy], i) => {
      const [px, py] = route[i];
      return Math.max(px, qx) > x0 && Math.min(px, qx) < x1 && Math.max(py, qy) > y0 && Math.min(py, qy) < y1;
    });
  });
  return blocked ? null : simplifyRoute(route);
}
function laneRoute(start, end, startBox, endBox, obstacles, lane) {
  const side = sideOf(start, startBox);
  const along = isVertical(side) ? [1, 0] : [0, 1];
  const middle = (p) => [
    p[0] - lane * along[0],
    p[1] - lane * along[1]
  ];
  const a = middle(start);
  const b = middle(end);
  const backwards = a[0] > b[0] || a[0] === b[0] && a[1] > b[1];
  const route = backwards ? routeElbow(b, a, endBox, startBox, obstacles).reverse() : routeElbow(a, b, startBox, endBox, obstacles);
  return offsetRoute(route, lane, along, start, end);
}
function offsetRoute(route, lane, along, start, end) {
  if (route.length <= 2)
    return [start, end];
  const left = route.slice(1).map((q, i) => {
    const p = route[i];
    return [Math.sign(q[1] - p[1]), -Math.sign(q[0] - p[0])];
  });
  const by = lane * (left[0][0] * along[0] + left[0][1] * along[1]);
  if (!by)
    return route;
  const moved = route.map((p, i) => {
    const before = left[i - 1];
    const after = left[i];
    let [x, y] = p;
    if (after)
      [x, y] = [x + by * after[0], y + by * after[1]];
    if (before && after && before[0] * after[0] + before[1] * after[1] === 0) {
      [x, y] = [x + by * before[0], y + by * before[1]];
    } else if (before && !after) {
      [x, y] = [x + by * before[0], y + by * before[1]];
    }
    return [x, y];
  });
  moved[0] = start;
  moved[moved.length - 1] = end;
  return simplifyRoute(moved);
}
function inTheWayOf(from, to, joined2, pad) {
  const byEnd = (b, x, y) => x > b.x - pad && x < b.x + b.width + pad && y > b.y - pad && y < b.y + b.height + pad;
  return (b) => b.width > 0 && b.height > 0 && !joined2.some((j) => j === b || overlaps(j, b)) && !byEnd(b, from[0], from[1]) && !byEnd(b, to[0], to[1]);
}
function nearestTo(from, to, obstacles, most) {
  const x0 = Math.min(from[0], to[0]) - OBSTACLE_REACH;
  const x1 = Math.max(from[0], to[0]) + OBSTACLE_REACH;
  const y0 = Math.min(from[1], to[1]) - OBSTACLE_REACH;
  const y1 = Math.max(from[1], to[1]) + OBSTACLE_REACH;
  const cx = (from[0] + to[0]) / 2;
  const cy = (from[1] + to[1]) / 2;
  const near = [];
  for (const b of obstacles) {
    if (b.x > x1 || b.x + b.width < x0 || b.y > y1 || b.y + b.height < y0)
      continue;
    const d = Math.max(0, Math.abs(b.x + b.width / 2 - cx) - b.width / 2) + Math.max(0, Math.abs(b.y + b.height / 2 - cy) - b.height / 2);
    near.push({ box: b, d });
  }
  near.sort((p, q) => p.d - q.d);
  return near.slice(0, most).map((n) => n.box);
}
var Frontier = class {
  size = 0;
  costs = new Float64Array(1024);
  items = new Int32Array(1024);
  clear() {
    this.size = 0;
  }
  /** The least cost there is. */
  get least() {
    return this.costs[0];
  }
  push(item, cost) {
    if (this.size === this.items.length) {
      const [costs2, items2] = [this.costs, this.items];
      this.costs = new Float64Array(this.size * 2);
      this.items = new Int32Array(this.size * 2);
      this.costs.set(costs2);
      this.items.set(items2);
    }
    const { costs, items } = this;
    let i = this.size++;
    while (i > 0) {
      const parent = i - 1 >> 1;
      if (costs[parent] <= cost)
        break;
      costs[i] = costs[parent];
      items[i] = items[parent];
      i = parent;
    }
    costs[i] = cost;
    items[i] = item;
  }
  /** Takes the one with the least cost. */
  pop() {
    const { costs, items } = this;
    const top = items[0];
    const size = --this.size;
    const cost = costs[size];
    const item = items[size];
    let i = 0;
    for (; ; ) {
      let child = 2 * i + 1;
      if (child >= size)
        break;
      if (child + 1 < size && costs[child + 1] < costs[child])
        child++;
      if (costs[child] >= cost)
        break;
      costs[i] = costs[child];
      items[i] = items[child];
      i = child;
    }
    costs[i] = cost;
    items[i] = item;
    return top;
  }
};
var frontier = new Frontier();
var leastBendsAt = (d, last, x, y) => ((d * 5 + last + 1) * 3 + x + 1) * 3 + y + 1;
var LEAST_BENDS = (() => {
  const table = new Uint8Array(4 * 5 * 9);
  const fewest = (d, last, x, y) => {
    let ways = [{ d, x, y }];
    for (let bends = 0; ; bends++) {
      ways = ways.map((w) => ({
        d: w.d,
        x: DIRS[w.d][0] === w.x ? 0 : w.x,
        y: DIRS[w.d][1] === w.y ? 0 : w.y
      }));
      const there = ways.filter((w) => w.x === 0 && w.y === 0);
      if (there.some((w) => last < 0 || w.d === last))
        return bends;
      if (there.length > 0)
        return bends + 1;
      ways = ways.flatMap((w) => [1, 3].map((turn) => ({ ...w, d: (w.d + turn) % 4 })));
    }
  };
  for (let d = 0; d < 4; d++) {
    for (let last = -1; last < 4; last++) {
      for (const x of [-1, 0, 1]) {
        for (const y of [-1, 0, 1])
          table[leastBendsAt(d, last, x, y)] = fewest(d, last, x, y);
      }
    }
  }
  return table;
})();
var SHUT_RIGHT = 1;
var SHUT_DOWN = 2;
var scratch = {
  shut: new Uint8Array(0),
  best: new Float64Array(0),
  cameFrom: new Int32Array(0),
  done: new Uint8Array(0)
};
function scratchFor(points) {
  if (scratch.shut.length < points) {
    scratch = {
      shut: new Uint8Array(points),
      best: new Float64Array(points * 5),
      cameFrom: new Int32Array(points * 5),
      done: new Uint8Array(points * 5)
    };
  }
  scratch.shut.fill(0, 0, points);
  scratch.best.fill(Infinity, 0, points * 5);
  scratch.cameFrom.fill(-1, 0, points * 5);
  scratch.done.fill(0, 0, points * 5);
  return scratch;
}
var firstOver = (sorted, x) => {
  let [low, high] = [0, sorted.length];
  while (low < high) {
    const middle = low + high >> 1;
    if (sorted[middle] > x)
      high = middle;
    else
      low = middle + 1;
  }
  return low;
};
var firstNotUnder = (sorted, x) => {
  let [low, high] = [0, sorted.length];
  while (low < high) {
    const middle = low + high >> 1;
    if (sorted[middle] >= x)
      high = middle;
    else
      low = middle + 1;
  }
  return low;
};
function routeAroundBoxes(start, from, startDir, end, to, endDir, boxes, margin) {
  if (boxes.length === 0)
    return null;
  const pad = margin - 1;
  const walls = boxes.map((b) => ({
    x0: b.x - pad,
    y0: b.y - pad,
    x1: b.x + b.width + pad,
    y1: b.y + b.height + pad
  }));
  const inside = (x, y) => walls.some((w) => x > w.x0 && x < w.x1 && y > w.y0 && y < w.y1);
  if (inside(from[0], from[1]) || inside(to[0], to[1]))
    return null;
  const xs = /* @__PURE__ */ new Set([from[0], to[0], (from[0] + to[0]) / 2]);
  const ys = /* @__PURE__ */ new Set([from[1], to[1], (from[1] + to[1]) / 2]);
  for (const b of boxes) {
    xs.add(b.x - margin);
    xs.add(b.x + b.width + margin);
    ys.add(b.y - margin);
    ys.add(b.y + b.height + margin);
  }
  for (const a of boxes) {
    let right = null;
    let below = null;
    for (const b of boxes) {
      if (b.x > a.x + a.width && (!right || b.x < right.x))
        right = b;
      if (b.y > a.y + a.height && (!below || b.y < below.y))
        below = b;
    }
    if (right)
      xs.add((a.x + a.width + right.x) / 2);
    if (below)
      ys.add((a.y + a.height + below.y) / 2);
  }
  const X = Array.from(xs).sort((p, q) => p - q);
  const Y = Array.from(ys).sort((p, q) => p - q);
  const fi = X.indexOf(from[0]);
  const fj = Y.indexOf(from[1]);
  const ti = X.indexOf(to[0]);
  const tj = Y.indexOf(to[1]);
  const [columns, rows] = [X.length, Y.length];
  const { shut, best, cameFrom, done } = scratchFor(columns * rows);
  for (const { x0, y0, x1, y1 } of walls) {
    const [left, right] = [firstOver(X, x0), firstNotUnder(X, x1)];
    const [top, bottom] = [firstOver(Y, y0), firstNotUnder(Y, y1)];
    for (let i = Math.max(0, left - 1); i < right; i++) {
      for (let j = top; j < bottom; j++)
        shut[i * rows + j] |= SHUT_RIGHT;
    }
    for (let i = left; i < right; i++) {
      for (let j = Math.max(0, top - 1); j < bottom; j++)
        shut[i * rows + j] |= SHUT_DOWN;
    }
  }
  const isShut = (i, j, d) => d === 0 ? (shut[i * rows + j] & SHUT_RIGHT) !== 0 : d === 1 ? (shut[i * rows + j] & SHUT_DOWN) !== 0 : d === 2 ? (shut[(i - 1) * rows + j] & SHUT_RIGHT) !== 0 : (shut[i * rows + j - 1] & SHUT_DOWN) !== 0;
  const midX = (from[0] + to[0]) / 2;
  const midY = (from[1] + to[1]) / 2;
  const firstDir = startDir ? DIR_OF_SIDE[startDir] : -1;
  const lastDir = endDir ? (DIR_OF_SIDE[endDir] + 2) % 4 : -1;
  const key = (i, j, d) => (i * rows + j) * 5 + (d + 1);
  const heuristic = (i, j, d) => {
    const [dx, dy] = [to[0] - X[i], to[1] - Y[j]];
    const bends = d < 0 ? 0 : LEAST_BENDS[leastBendsAt(d, lastDir, Math.sign(dx), Math.sign(dy))];
    return Math.abs(dx) + Math.abs(dy) + bends * BEND_COST;
  };
  frontier.clear();
  frontier.push(key(fi, fj, firstDir), heuristic(fi, fj, firstDir));
  best[key(fi, fj, firstDir)] = 0;
  let goal = -1;
  let total = Infinity;
  while (frontier.size > 0 && frontier.least < total) {
    const at = frontier.pop();
    if (done[at])
      continue;
    done[at] = 1;
    const here = at % 5 - 1;
    const cell = (at - here - 1) / 5;
    const nj = cell % rows;
    const ni = (cell - nj) / rows;
    const cost = best[at];
    if (ni === ti && nj === tj) {
      const all = cost + (lastDir >= 0 && here !== lastDir ? BEND_COST : 0);
      if (all < total)
        [goal, total] = [at, all];
      continue;
    }
    for (let d = 0; d < 4; d++) {
      if (here >= 0 && d === (here + 2) % 4)
        continue;
      const i = ni + (d === 0 ? 1 : d === 2 ? -1 : 0);
      const j = nj + (d === 1 ? 1 : d === 3 ? -1 : 0);
      if (i < 0 || j < 0 || i >= columns || j >= rows || isShut(ni, nj, d))
        continue;
      const k = key(i, j, d);
      if (done[k])
        continue;
      const length = Math.abs(X[i] - X[ni]) + Math.abs(Y[j] - Y[nj]);
      const offCentre = d % 2 === 0 ? Math.abs(Y[j] - midY) : Math.abs(X[i] - midX);
      const g = cost + length * (1 + offCentre * OFF_CENTRE_COST) + (here >= 0 && d !== here ? BEND_COST : 0);
      if (g >= best[k])
        continue;
      best[k] = g;
      cameFrom[k] = at;
      frontier.push(k, g + heuristic(i, j, d));
    }
  }
  if (goal < 0)
    return null;
  const path = [];
  for (let k = goal; k >= 0; k = cameFrom[k]) {
    const cell = Math.floor(k / 5);
    path.push([X[Math.floor(cell / rows)], Y[cell % rows]]);
  }
  path.reverse();
  return simplifyRoute([start, ...path, end]);
}
function simplifyRoute(points) {
  const out = [];
  for (const p of points) {
    const last = out[out.length - 1];
    if (last && last[0] === p[0] && last[1] === p[1])
      continue;
    const before = out[out.length - 2];
    if (before && last && (before[0] === last[0] && last[0] === p[0] || before[1] === last[1] && last[1] === p[1])) {
      out[out.length - 1] = p;
      continue;
    }
    out.push(p);
  }
  return out;
}
function departPoint(pt, dir) {
  switch (dir) {
    case "top":
      return [pt[0], pt[1] - MARGIN];
    case "bottom":
      return [pt[0], pt[1] + MARGIN];
    case "left":
      return [pt[0] - MARGIN, pt[1]];
    case "right":
      return [pt[0] + MARGIN, pt[1]];
  }
}
function stepOut([x, y], dir, box, by) {
  switch (dir) {
    case "top":
      return [x, Math.min(y, box.y) - by];
    case "bottom":
      return [x, Math.max(y, box.y + box.height) + by];
    case "left":
      return [Math.min(x, box.x) - by, y];
    case "right":
      return [Math.max(x, box.x + box.width) + by, y];
  }
}
var OPPOSITE = {
  top: "bottom",
  bottom: "top",
  left: "right",
  right: "left"
};
function roomBetween(start, startDir, end, endDir) {
  if (endDir !== OPPOSITE[startDir])
    return null;
  const along = isVertical(startDir) ? 1 : 0;
  const ahead = startDir === "right" || startDir === "bottom" ? 1 : -1;
  const room = (end[along] - start[along]) * ahead;
  return room > 0 ? room : null;
}
function isVertical(dir) {
  return dir === "top" || dir === "bottom";
}
function halfwayAcross(start, end, leaves) {
  const turn = ([x, y]) => isVertical(leaves) ? [x, (start[1] + end[1]) / 2] : [(start[0] + end[0]) / 2, y];
  return [start, turn(start), turn(end), end];
}
function routeBothDirections(start, end, startDir, endDir) {
  const room = roomBetween(start, startDir, end, endDir);
  if (room !== null && room < 2 * MARGIN)
    return halfwayAcross(start, end, startDir);
  const depart = departPoint(start, startDir);
  const approach = departPoint(end, endDir);
  if (isVertical(startDir) && isVertical(endDir)) {
    const midY = (depart[1] + approach[1]) / 2;
    return [start, depart, [depart[0], midY], [approach[0], midY], approach, end];
  }
  if (!isVertical(startDir) && !isVertical(endDir)) {
    const midX = (depart[0] + approach[0]) / 2;
    return [start, depart, [midX, depart[1]], [midX, approach[1]], approach, end];
  }
  if (isVertical(startDir)) {
    const corner = [depart[0], approach[1]];
    return [start, depart, corner, approach, end];
  } else {
    const corner = [approach[0], depart[1]];
    return [start, depart, corner, approach, end];
  }
}
function routeStartDirection(start, end, startDir) {
  const depart = departPoint(start, startDir);
  if (isVertical(startDir)) {
    return [start, depart, [end[0], depart[1]], end];
  } else {
    return [start, depart, [depart[0], end[1]], end];
  }
}
function routeEndDirection(start, end, endDir) {
  const approach = departPoint(end, endDir);
  if (isVertical(endDir)) {
    return [start, [start[0], approach[1]], approach, end];
  } else {
    return [start, [approach[0], start[1]], approach, end];
  }
}

// ../math/dist/text.js
var isFreeText = (el) => el.type === "text" && !el.containerId;
function listMarker(line2) {
  const found = /^( *)(?:(•)|(\d{1,3})\.) +/.exec(line2);
  if (!found)
    return null;
  const [all, spaces, bullet, number] = found;
  return bullet ? { kind: "bullet", indent: spaces.length, length: all.length } : { kind: "number", indent: spaces.length, length: all.length, number: Number(number) };
}

// ../math/dist/richText.js
var TEXT_MARKS = ["bold", "italic", "underline", "strike", "code"];
var PLAIN_FORMAT = {
  bold: false,
  italic: false,
  underline: false,
  strike: false,
  code: false,
  color: null,
  highlight: null,
  link: null
};
var hex = (value) => typeof value === "string" && /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(value) ? value.toLowerCase() : null;
var formatOf = (run2) => ({
  bold: run2?.bold === true,
  italic: run2?.italic === true,
  underline: run2?.underline === true,
  strike: run2?.strike === true,
  code: run2?.code === true,
  color: hex(run2?.color),
  highlight: hex(run2?.highlight),
  link: typeof run2?.link === "string" && run2.link ? run2.link : null
});
var run = (text, format) => {
  const out = { text };
  for (const mark of TEXT_MARKS)
    if (format[mark])
      out[mark] = true;
  if (format.color)
    out.color = format.color;
  if (format.highlight)
    out.highlight = format.highlight;
  if (format.link)
    out.link = format.link;
  return out;
};
var sameLook = (a, b) => a.link === b.link && a.color === b.color && a.highlight === b.highlight && TEXT_MARKS.every((mark) => a[mark] === b[mark]);
var isPlain = (r) => sameLook(formatOf(r), PLAIN_FORMAT);
function merged(runs) {
  const out = [];
  for (const r of runs) {
    if (!r.text)
      continue;
    const last = out[out.length - 1];
    if (last && sameLook(formatOf(last), formatOf(r)))
      last.text += r.text;
    else
      out.push(run(r.text, formatOf(r)));
  }
  return out;
}
var plainText = (runs) => runs.map((r) => r.text).join("");
function storedRuns(runs) {
  const out = merged(runs);
  return out.every(isPlain) ? void 0 : out;
}
var formatted = (runs) => ({
  text: plainText(runs),
  runs: storedRuns(runs)
});
var healed = /* @__PURE__ */ new WeakMap();
function textRuns(label) {
  const { text, runs } = label;
  const plain = () => text ? [{ text }] : [];
  if (!Array.isArray(runs) || runs.length === 0)
    return plain();
  const known = healed.get(runs);
  if (known?.text === text)
    return known.runs;
  const valid2 = runs.every((r) => !!r && typeof r === "object" && typeof r.text === "string");
  const out = valid2 ? retext(merged(runs), text) : plain();
  healed.set(runs, { text, runs: out });
  return out;
}
function retext(runs, text) {
  const before = plainText(runs);
  if (before === text)
    return runs;
  const shared = Math.min(before.length, text.length);
  let start = 0;
  while (start < shared && before[start] === text[start])
    start++;
  let end = 0;
  while (end < shared - start && before[before.length - 1 - end] === text[text.length - 1 - end]) {
    end++;
  }
  const words = text.slice(start, text.length - end);
  return replaceRange(runs, start, before.length - end, words);
}
function sliceRuns(runs, from, to = Infinity) {
  const out = [];
  let at = 0;
  for (const r of runs) {
    const text = r.text.slice(Math.max(0, from - at), Math.max(0, to - at));
    if (text)
      out.push(run(text, formatOf(r)));
    at += r.text.length;
  }
  return out;
}
function formatAt(runs, at) {
  const text = plainText(runs);
  const before = at > 0 && text[at - 1] !== "\n";
  const index = before ? at - 1 : text[at] !== "\n" ? at : -1;
  if (index < 0)
    return PLAIN_FORMAT;
  const look = formatOf(sliceRuns(runs, index, index + 1)[0]);
  if (!look.link || before && formatOf(sliceRuns(runs, at, at + 1)[0]).link === look.link) {
    return look;
  }
  return { ...look, link: null };
}
function replaceRange(runs, from, to, by) {
  const middle = typeof by !== "string" ? by : [run(by, to > from ? formatOf(sliceRuns(runs, from, from + 1)[0]) : formatAt(runs, from))];
  return merged([...sliceRuns(runs, 0, from), ...middle, ...sliceRuns(runs, to)]);
}
function rangeFormat(runs, from = 0, to = Infinity) {
  const parts = sliceRuns(runs, from, to).filter((r) => r.text.trim());
  if (parts.length === 0)
    return PLAIN_FORMAT;
  const looks = parts.map(formatOf);
  const all = (mark) => looks.every((l) => l[mark]);
  const shared = (what) => looks.every((l) => l[what] === looks[0][what]) ? looks[0][what] : null;
  return {
    bold: all("bold"),
    italic: all("italic"),
    underline: all("underline"),
    strike: all("strike"),
    code: all("code"),
    color: shared("color"),
    highlight: shared("highlight"),
    link: shared("link")
  };
}
function formatRange(runs, change, from = 0, to = Infinity) {
  return merged([
    ...sliceRuns(runs, 0, from),
    ...sliceRuns(runs, from, to).map((r) => run(r.text, { ...formatOf(r), ...change })),
    ...sliceRuns(runs, to)
  ]);
}

// ../math/dist/frames.js
var FRAME_TITLE = { fontSize: 14, height: 18, gap: 7 };
var FRAME_STROKE = "#868e96";
var isFrame = (el) => el?.type === "frame";
var frameInk = (frame) => frame.strokeColor === FRAME_STROKE ? "#495057" : frame.strokeColor;

// ../math/dist/tableLayout.js
var TABLE = {
  /** A new column and row. */
  column: 140,
  row: 44,
  /** The least a column or a row can be made by hand. */
  minColumn: 40,
  minRow: 28,
  /** Between a cell's edge and its words. */
  padX: 10,
  padY: 8,
  lineHeight: 1.25,
  fontSize: 16,
  /** Lines between cells, and the tint behind titles. */
  stroke: "#adb5bd",
  background: "#ffffff",
  header: "#e9ecef",
  /** Behind every other row, when it's striped. */
  stripe: "#f3f5f7",
  /** Rounded corners. */
  corner: 6,
  /** More than this many cells is a spreadsheet, not a diagram. */
  maxCells: 2e3,
  maxColumns: 200
};
var COMPACT = { padX: 6, padY: 3, row: 24, minRow: 18 };
var cellSpace = (table) => table.compact ? COMPACT : TABLE;
var isTable = (el) => el?.type === "table";
var cellKey = (row, column) => `${row}:${column}`;
var trackField = (axis) => axis === "row" ? "rows" : "columns";
var finiteOr = (n, fallback) => typeof n === "number" && Number.isFinite(n) ? n : fallback;
function trackOrder(tracks) {
  const entries = Object.entries(tracks ?? {}).filter(([, t]) => !!t && typeof t === "object");
  entries.sort(([a, x], [b, y]) => finiteOr(x.at, 0) - finiteOr(y.at, 0) || (a < b ? -1 : 1));
  return entries.map(([id]) => id);
}
function place(tracks, fallback) {
  let start = 0;
  const placed2 = trackOrder(tracks).map((id) => {
    const size = Math.max(1, finiteOr(tracks[id].size, fallback));
    const track = { id, start, size, header: tracks[id].header === true };
    start += size;
    return track;
  });
  return [placed2, start];
}
var layouts = /* @__PURE__ */ new WeakMap();
function tableLayout(table) {
  const known = layouts.get(table.columns);
  if (known && known.rows === table.rows)
    return known.layout;
  const [columns, width2] = place(table.columns, TABLE.column);
  const [rows, height] = place(table.rows, TABLE.row);
  const layout = { rows, columns, width: width2, height };
  layouts.set(table.columns, { rows: table.rows, columns: table.columns, layout });
  return layout;
}
var NO_MERGES = /* @__PURE__ */ new Map();
var merges = /* @__PURE__ */ new WeakMap();
function mergedCells(table) {
  const { cells } = table;
  if (!cells)
    return NO_MERGES;
  const known = merges.get(cells);
  if (known && known.rows === table.rows && known.columns === table.columns)
    return known.found;
  const reaching = Object.entries(cells).filter(([, cell]) => typeof cell?.to === "string");
  const found = reaching.length > 0 ? findMerges(table, reaching) : NO_MERGES;
  merges.set(cells, { rows: table.rows, columns: table.columns, found });
  return found;
}
function findMerges(table, reaching) {
  const layout = tableLayout(table);
  const places = (tracks) => new Map(tracks.map((t, i) => [t.id, i]));
  const [rowAt, columnAt] = [places(layout.rows), places(layout.columns)];
  const areas = reaching.flatMap(([key, { to }]) => {
    const [row, column] = key.split(":");
    const [lastRow, lastColumn] = to.split(":");
    const top = rowAt.get(row);
    const left = columnAt.get(column);
    if (top === void 0 || left === void 0)
      return [];
    const bottom = Math.max(top, rowAt.get(lastRow) ?? top);
    const right = Math.max(left, columnAt.get(lastColumn) ?? left);
    return bottom > top || right > left ? [{ top, left, bottom, right }] : [];
  });
  areas.sort((a, b) => a.top - b.top || a.left - b.left);
  const found = /* @__PURE__ */ new Map();
  for (const { top, left, bottom, right } of areas) {
    const rows = layout.rows.slice(top, bottom + 1).map((t) => t.id);
    const columns = layout.columns.slice(left, right + 1).map((t) => t.id);
    const keys = rows.flatMap((r) => columns.map((c) => cellKey(r, c)));
    if (keys.some((key) => found.has(key)))
      continue;
    const merged2 = { cell: { row: rows[0], column: columns[0] }, rows, columns };
    for (const key of keys)
      found.set(key, merged2);
  }
  return found;
}
var firstCell = (table, cell) => mergedCells(table).get(cellKey(cell.row, cell.column))?.cell ?? cell;
function isCovered(table, row, column) {
  const merged2 = mergedCells(table).get(cellKey(row, column));
  return !!merged2 && (merged2.cell.row !== row || merged2.cell.column !== column);
}
function cellBox(table, { row, column }) {
  const layout = tableLayout(table);
  const merged2 = mergedCells(table).get(cellKey(row, column));
  const { rows, columns } = merged2 ?? { rows: [row], columns: [column] };
  const span = (tracks, ids) => {
    const first = tracks.find((t) => t.id === ids[0]);
    const last = ids.length > 1 ? tracks.find((t) => t.id === ids[ids.length - 1]) : first;
    return first && last && { start: first.start, size: last.start + last.size - first.start };
  };
  const r = span(layout.rows, rows);
  const c = span(layout.columns, columns);
  return r && c ? { x: c.start, y: r.start, width: c.size, height: r.size } : null;
}
var trackAt = (tracks, at) => tracks.find((t) => at < t.start + t.size) ?? tracks[tracks.length - 1];
function cellAt(table, x, y) {
  const layout = tableLayout(table);
  const row = trackAt(layout.rows, y);
  const column = trackAt(layout.columns, x);
  return row && column ? firstCell(table, { row: row.id, column: column.id }) : null;
}
function cellRange(table, from, to) {
  const range = trackRange(table, from, to);
  const found = mergedCells(table);
  if (found.size === 0)
    return range;
  let { rows, columns } = range;
  for (; ; ) {
    const ends = rows.flatMap((r) => columns.flatMap((c) => {
      const merged2 = found.get(cellKey(r, c));
      return merged2 ? [merged2] : [];
    }));
    const { rows: order2, columns: across } = tableLayout(table);
    const wider = (tracks, now, more) => {
      const all = /* @__PURE__ */ new Set([...now, ...more]);
      return tracks.filter((t) => all.has(t.id)).map((t) => t.id);
    };
    const next = {
      rows: wider(order2, rows, ends.flatMap((m) => m.rows)),
      columns: wider(across, columns, ends.flatMap((m) => m.columns))
    };
    if (next.rows.length === rows.length && next.columns.length === columns.length)
      return next;
    ({ rows, columns } = next);
  }
}
function trackRange(table, from, to) {
  const layout = tableLayout(table);
  const between = (tracks, a, b) => {
    const i = tracks.findIndex((t) => t.id === a);
    const j = tracks.findIndex((t) => t.id === b);
    if (i < 0 || j < 0)
      return tracks.filter((t) => t.id === a || t.id === b).map((t) => t.id);
    return tracks.slice(Math.min(i, j), Math.max(i, j) + 1).map((t) => t.id);
  };
  return {
    rows: between(layout.rows, from.row, to.row),
    columns: between(layout.columns, from.column, to.column)
  };
}
function keptByTable() {
  const kept = /* @__PURE__ */ new WeakMap();
  return (table, given, workOut) => {
    const from = [table.rows, table.columns, ...given];
    const by = table.cells ?? table.columns;
    const known = kept.get(by);
    if (known?.from.length === from.length && known.from.every((v, i) => v === from[i])) {
      return known.found;
    }
    const found = workOut();
    kept.set(by, { from, found });
    return found;
  };
}
var keptLines = keptByTable();

// ../math/dist/contents.js
var isLinear = (el) => el.type === "line" || el.type === "arrow" || el.type === "freedraw";
function boxOf(el) {
  if (isLinear(el) && el.points?.length > 0) {
    const xs = el.points.map((p) => el.x + p[0]);
    const ys = el.points.map((p) => el.y + p[1]);
    return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
  }
  return { x0: el.x, y0: el.y, x1: el.x + el.width, y1: el.y + el.height };
}
var boxAround = (a, b) => ({
  x0: Math.min(a.x0, b.x0),
  y0: Math.min(a.y0, b.y0),
  x1: Math.max(a.x1, b.x1),
  y1: Math.max(a.y1, b.y1)
});
function boxOn(holder, el) {
  if (!holder.angle && !el.angle)
    return boxOf(el);
  const middle = { x: el.x + el.width / 2, y: el.y + el.height / 2 };
  const spots = isLinear(el) && el.points?.length > 0 ? el.points.map(([x, y]) => ({ x: el.x + x, y: el.y + y })) : [0, 1].flatMap((right) => [0, 1].map((down) => {
    const corner = { x: el.x + el.width * right, y: el.y + el.height * down };
    return el.angle ? rotate(corner, middle, el.angle) : corner;
  }));
  return spots.map(({ x, y }) => {
    const [px, py] = turnedBack(holder, x, y);
    return { x0: px, y0: py, x1: px, y1: py };
  }).reduce(boxAround);
}
function contentsOf(holder, elements) {
  const outer = boxOf(holder);
  const on = (el) => boxOn(holder, el);
  const inTable = isTable(holder);
  const connectors = [];
  const rest = [];
  const groups = /* @__PURE__ */ new Map();
  let after = false;
  const level = holder.zIndex ?? Number.NEGATIVE_INFINITY;
  const onTop = (el) => {
    const z = el.zIndex ?? Number.NEGATIVE_INFINITY;
    return z === level ? after : z > level;
  };
  for (const el of elements) {
    if (el.id === holder.id)
      after = true;
    if (el.isDeleted || el.id === holder.id || el.diagramId !== holder.diagramId)
      continue;
    if (el.type === "text" && el.containerId)
      continue;
    if (inTable && (isFrame(el) || !onTop(el)))
      continue;
    const group = el.groupIds?.[0];
    if (group && !holder.groupIds?.includes(group)) {
      const all = groups.get(group);
      groups.set(group, all ? boxAround(all, on(el)) : on(el));
    }
    if (el.type === "arrow" || el.type === "line")
      connectors.push(el);
    else
      rest.push(el);
  }
  const contains = (x, y) => x >= outer.x0 && x <= outer.x1 && y >= outer.y0 && y <= outer.y1;
  const area = (b) => (b.x1 - b.x0) * (b.y1 - b.y0);
  const holds2 = (box) => contains((box.x0 + box.x1) / 2, (box.y0 + box.y1) / 2) && area(box) < area(outer);
  const inside = [];
  const ids = /* @__PURE__ */ new Set();
  const take = (el) => {
    inside.push(el);
    ids.add(el.id);
  };
  const groupIn = (el) => {
    const all = el.groupIds?.[0] ? groups.get(el.groupIds[0]) : void 0;
    return all && holds2(all);
  };
  for (const el of rest) {
    const own = on(el);
    const box = groups.get(el.groupIds?.[0] ?? "") ?? own;
    const whole = contains(own.x0, own.y0) && contains(own.x1, own.y1);
    if (holds2(box) && (!isFrame(el) || whole))
      take(el);
  }
  for (const el of connectors) {
    const end = (binding, point) => binding ? ids.has(binding.elementId) || inTable && binding.elementId === holder.id : !!point && contains(...turnedBack(holder, el.x + point[0], el.y + point[1]));
    const own = [el.startBinding, el.endBinding].every((b) => b?.elementId === holder.id);
    if (groupIn(el) || !own && end(el.startBinding, el.points[0]) && end(el.endBinding, el.points.at(-1))) {
      take(el);
    }
  }
  return inside;
}
function holderOfEach(elements, holders, smallerLast) {
  const holderOf = /* @__PURE__ */ new Map();
  for (const holder of holders.filter((el) => !el.isDeleted).sort(smallerLast)) {
    for (const el of contentsOf(holder, elements))
      holderOf.set(el.id, holder.id);
  }
  return holderOf;
}
var tableOfEach = (elements) => holderOfEach(elements, elements.filter((el) => isTable(el)), (a, b) => b.width * b.height - a.width * a.height);

// ../math/dist/tableChanges.js
function newGrid(id, size, options = {}) {
  const count = (n, most) => Math.min(most, Math.max(1, Math.round(n)));
  const columnCount = count(size.columns, TABLE.maxColumns);
  const rowCount = count(size.rows, Math.floor(TABLE.maxCells / columnCount) || 1);
  const { columnSize = TABLE.column, rowSize = TABLE.row, header = true, words } = options;
  const columnIds = Array.from({ length: columnCount }, id);
  const rowIds = Array.from({ length: rowCount }, id);
  const grid = {
    columns: Object.fromEntries(columnIds.map((c, i) => [c, { at: i, size: columnSize }])),
    rows: Object.fromEntries(rowIds.map((r, i) => [
      r,
      { at: i, size: rowSize, min: rowSize, ...header && i === 0 ? { header: true } : {} }
    ])),
    cells: {}
  };
  words?.slice(0, rowCount).forEach((line2, r) => {
    line2.slice(0, columnCount).forEach((word, c) => {
      const cell = typeof word === "string" ? { text: word } : word;
      if (!isPlainCell(cell))
        grid.cells[cellKey(rowIds[r], columnIds[c])] = cell;
    });
  });
  const { width: width2, height } = tableLayout(grid);
  return { ...grid, width: width2, height };
}
function isPlainCell(cell) {
  return Object.entries(cell).every(([k, v]) => v === void 0 || k === "text" && !v);
}
function changeCells(table, changes) {
  const cells = {};
  for (const [key, cell] of Object.entries(table.cells ?? {})) {
    const [row, column] = key.split(":");
    if (cell && table.rows[row] && table.columns[column])
      cells[key] = cell;
  }
  for (const [key, change] of Object.entries(changes)) {
    const [row, column] = key.split(":");
    if (!table.rows[row] || !table.columns[column])
      continue;
    const next = { ...change && { ...cells[key], ...change }, text: "" };
    if (change)
      next.text = change.text ?? cells[key]?.text ?? "";
    for (const k of Object.keys(next)) {
      if (next[k] === void 0)
        delete next[k];
    }
    if (isPlainCell(next))
      delete cells[key];
    else
      cells[key] = next;
  }
  return { cells };
}
function sized(table, change) {
  const { width: width2, height } = tableLayout({ ...table, ...change });
  return { ...change, width: width2, height };
}
function reach({ rows, columns }) {
  if (rows.length * columns.length < 2)
    return void 0;
  return cellKey(rows[rows.length - 1], columns[columns.length - 1]);
}
function mergeCells(table, among) {
  if (among.rows.length === 0 || among.columns.length === 0)
    return null;
  const ends = (i) => ({ row: among.rows.at(i), column: among.columns.at(i) });
  const area = cellRange(table, ends(0), ends(-1));
  const to = reach(area);
  if (!to)
    return null;
  const all = area.rows.flatMap((row) => area.columns.map((column) => ({ row, column })));
  const [first] = all.map((c) => cellKey(c.row, c.column));
  const written2 = all.flatMap(({ row, column }) => {
    const cell = table.cells[cellKey(row, column)];
    return cell?.text && !isCovered(table, row, column) ? [cell] : [];
  });
  const runs = written2.flatMap((cell, i) => [
    ...i > 0 ? [{ text: "\n" }] : [],
    ...textRuns(cell)
  ]);
  const { text: _text, runs: _runs, ...wrote } = written2[0] ?? { text: "" };
  const cells = { ...table.cells };
  for (const { row, column } of all)
    delete cells[cellKey(row, column)];
  const own = table.cells[first];
  const backgroundColor = own?.backgroundColor ?? wrote.backgroundColor;
  cells[first] = {
    ...wrote,
    ...own?.text ? own : {},
    runs: void 0,
    ...formatted(runs),
    ...backgroundColor ? { backgroundColor } : {},
    to
  };
  if (!cells[first].runs)
    delete cells[first].runs;
  return { cells };
}
function mergeAreas(table, areas) {
  const { rows, columns } = tableLayout(table);
  let { cells } = table;
  areas.forEach((row, r) => row.forEach(({ over }, c) => {
    if (!over || !rows[r] || !columns[c])
      return;
    const among = {
      rows: rows.slice(r, r + over[0]).map((t) => t.id),
      columns: columns.slice(c, c + over[1]).map((t) => t.id)
    };
    cells = mergeCells({ ...table, cells }, among)?.cells ?? cells;
  }));
  return { cells };
}
function resizeTracks(table, axis, ids, size) {
  const field = trackField(axis);
  const to = Math.max(axis === "row" ? cellSpace(table).minRow : TABLE.minColumn, size);
  const tracks = { ...table[field] };
  for (const id of ids) {
    if (tracks[id]) {
      tracks[id] = { ...tracks[id], size: to, ...axis === "row" ? { min: to } : {} };
    }
  }
  return sized(table, { [field]: tracks });
}
function spacedTable(table, compact) {
  if (!!table.compact === compact)
    return {};
  const [was, now] = [cellSpace(table), cellSpace({ compact })];
  const rows = Object.fromEntries(Object.entries(table.rows).map(([id, track]) => {
    const size = Math.max(now.minRow, (track.min ?? was.row) + now.row - was.row);
    return [id, { ...track, size, min: size }];
  }));
  return { ...sized(table, { rows }), compact: compact || void 0 };
}
function setHeader(table, axis, on, count = 1) {
  const field = trackField(axis);
  const order2 = trackOrder(table[field]);
  let titles = Math.min(order2.length, Math.max(1, count));
  for (const merged2 of mergedCells(table).values()) {
    const over = axis === "row" ? merged2.rows : merged2.columns;
    if (over[0] === order2[0])
      titles = Math.max(titles, over.length);
  }
  const isTitle = new Set(on ? order2.slice(0, titles) : []);
  return {
    [field]: Object.fromEntries(Object.entries(table[field]).map(([id, track]) => {
      const { header: _header, ...plain } = track;
      return [id, isTitle.has(id) ? { ...plain, header: true } : plain];
    }))
  };
}

// ../math/dist/cellContents.js
var CELL_ROOM = 8;
var isConnector = (el) => el.type === "arrow" || el.type === "line";
function placeIn(table, elements) {
  const box = elements.map((el) => boxOn(table, el)).reduce(boxAround);
  const [left, top] = [box.x0 - table.x, box.y0 - table.y];
  const [width2, height] = [box.x1 - box.x0, box.y1 - box.y0];
  const cell = cellAt(table, left + width2 / 2, top + height / 2);
  const at = cell && cellBox(table, cell);
  return at ? { cell, x: left - at.x, y: top - at.y, width: width2, height } : null;
}
function shapesInCells(table, elements) {
  const units = /* @__PURE__ */ new Map();
  for (const el of contentsOf(table, elements)) {
    const group = el.groupIds?.[0];
    const joined2 = isConnector(el) && (el.startBinding || el.endBinding);
    if (joined2 && !group)
      continue;
    const key = group && !table.groupIds?.includes(group) ? `group:${group}` : el.id;
    units.set(key, [...units.get(key) ?? [], el]);
  }
  return Array.from(units.values()).flatMap((unit) => {
    const at = placeIn(table, unit);
    return at ? [{ elements: unit, ...at }] : [];
  });
}
function withCellSize(table, cell, size) {
  const at = cellBox(table, cell);
  if (!at)
    return table;
  const merged2 = mergedCells(table).get(cellKey(cell.row, cell.column));
  const layout = tableLayout(table);
  let grown = table;
  const grow = (axis, ids, lacks) => {
    if (lacks <= 0)
      return;
    const last = ids[ids.length - 1];
    const track = layout[trackField(axis)].find((t) => t.id === last);
    const to = Math.ceil(track.size + lacks);
    grown = { ...grown, ...resizeTracks(grown, axis, [last], to) };
  };
  grow("column", merged2?.columns ?? [cell.column], size.width - at.width);
  grow("row", merged2?.rows ?? [cell.row], size.height - at.height);
  return grown;
}

// ../math/dist/tableCells.js
var cellTextId = (tableId, { row, column }) => `${tableId}#${cellKey(row, column)}`;
var cellTexts = /* @__PURE__ */ new WeakMap();
function cellText(table, at) {
  const cell = firstCell(table, at);
  const id = cellTextId(table.id, cell);
  let known = cellTexts.get(table);
  if (!known)
    cellTexts.set(table, known = /* @__PURE__ */ new Map());
  const made = known.get(id);
  if (made)
    return made;
  const box = cellBox(table, cell);
  if (!box)
    return null;
  const content = table.cells?.[cellKey(cell.row, cell.column)] ?? {};
  const { padX, padY } = cellSpace(table);
  const place3 = placedOn(table, {
    x: box.x + padX,
    y: box.y + padY,
    width: Math.max(1, box.width - 2 * padX),
    height: Math.max(1, box.height - 2 * padY)
  });
  const text = {
    id,
    type: "text",
    diagramId: table.diagramId,
    ...place3,
    angle: table.angle ?? 0,
    opacity: table.opacity,
    strokeColor: content.strokeColor ?? "#1e1e1e",
    backgroundColor: content.backgroundColor ?? "transparent",
    fillStyle: "none",
    strokeWidth: 0,
    strokeStyle: "solid",
    roughness: 0,
    seed: table.seed,
    renderMode: table.renderMode,
    layerId: table.layerId,
    groupIds: [],
    isLocked: table.isLocked,
    isDeleted: table.isDeleted,
    boundElements: [],
    version: table.version,
    updatedAt: table.updatedAt,
    text: typeof content.text === "string" ? content.text : "",
    ...content.runs ? { runs: content.runs } : {},
    fontSize: finiteOr(content.fontSize ?? table.fontSize, TABLE.fontSize),
    fontFamily: content.fontFamily ?? table.fontFamily ?? "sans-serif",
    textAlign: content.textAlign ?? "left",
    verticalAlign: content.verticalAlign ?? "middle",
    containerId: table.id,
    lineHeight: TABLE.lineHeight,
    autoResize: false
  };
  known.set(id, text);
  return text;
}
var written = /* @__PURE__ */ new WeakMap();
function writtenCells(table) {
  const known = written.get(table);
  if (known)
    return known;
  const { rows, columns } = tableLayout(table);
  const found = rows.flatMap(({ id: row }) => columns.flatMap(({ id: column }) => {
    const said = table.cells?.[cellKey(row, column)]?.text && !isCovered(table, row, column);
    const text = said ? cellText(table, { row, column }) : null;
    return text?.text.trim() ? [{ cell: { row, column }, text }] : [];
  }));
  written.set(table, found);
  return found;
}
function tableWords(table) {
  const { rows, columns } = tableLayout(table);
  return rows.map((r) => columns.map((c) => {
    const text = table.cells?.[cellKey(r.id, c.id)]?.text;
    return typeof text === "string" && !isCovered(table, r.id, c.id) ? text : "";
  }));
}
var keptFills = keptByTable();

// ../math/dist/tableEnds.js
var acrossRows = (side) => side === "left" || side === "right";
var isSideOf = (track, side) => acrossRows(side) === (track.axis === "row");
function endCell(table, track, side) {
  const { rows, columns } = tableLayout(table);
  const at = side === "left" || side === "top" ? 0 : -1;
  return track.axis === "row" ? { row: track.id, column: columns.at(at)?.id ?? "" } : { row: rows.at(at)?.id ?? "", column: track.id };
}
function trackAnchor(table, track, side) {
  const box = cellBox(table, endCell(table, track, side));
  if (!box)
    return null;
  const { width: width2, height } = tableLayout(table);
  const along = Math.min(1, Math.max(0, track.along));
  return track.axis === "row" ? [side === "right" ? 1 : 0, (box.y + box.height * along) / height] : [(box.x + box.width * along) / width2, side === "bottom" ? 1 : 0];
}
var BETWEEN = 16;
function sideOfBoth(a, b, axis) {
  const reach2 = (box) => axis === "row" ? [box.x, box.x + box.width] : [box.y, box.y + box.height];
  const [[a0, a1], [b0, b1]] = [reach2(a), reach2(b)];
  if (b0 - a1 >= BETWEEN || a0 - b1 >= BETWEEN)
    return null;
  const low = Math.abs(a0 - b0) < Math.abs(a1 - b1);
  if (axis === "row")
    return low ? "left" : "right";
  return low ? "top" : "bottom";
}
var quoted = (words) => words.replace(/\s+/g, " ").replace(/"/g, "'").trim();
function trackNamed(table, name, axis) {
  const { rows, columns } = tableLayout(table);
  const said = tableWords(table).map((row) => row.map(quoted));
  const wanted = quoted(name);
  if (!wanted)
    return null;
  const body = rows.flatMap((row, r) => row.header ? [] : [{ id: row.id, words: said[r] }]);
  const called = (is) => {
    const row = axis === "column" ? void 0 : body.find(({ words }) => is(words[0] ?? "")) ?? body.find(({ words }) => words.some(is));
    if (row)
      return { axis: "row", id: row.id, along: 0.5 };
    const at = axis === "row" ? -1 : said[0]?.findIndex(is) ?? -1;
    return at < 0 ? null : { axis: "column", id: columns[at].id, along: 0.5 };
  };
  const lower = wanted.toLowerCase();
  return called((words) => words === wanted) ?? called((words) => words.toLowerCase() === lower);
}

// ../math/dist/links.js
var DIAGRAM = "diagram:";
var MAX_LENGTH = 2048;
var WEB = /* @__PURE__ */ new Set(["http:", "https:", "mailto:"]);
var diagramLink = (diagramId, shapeId) => `${DIAGRAM}${diagramId}${shapeId ? `#${shapeId}` : ""}`;
function safeUrl(value) {
  if (value.length > MAX_LENGTH)
    return null;
  try {
    const url = new URL(value);
    return WEB.has(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}
function parseLink(value) {
  if (typeof value !== "string")
    return null;
  if (value.startsWith(DIAGRAM)) {
    const [id, ...rest] = value.slice(DIAGRAM.length).split("#");
    const shape2 = rest.join("#");
    if (!id || id.length > 200 || shape2.length > 200)
      return null;
    return shape2 ? { kind: "diagram", id, shape: shape2 } : { kind: "diagram", id };
  }
  const url = safeUrl(value.trim());
  return url ? { kind: "web", url } : null;
}
function webLink(value) {
  const link = parseLink(value);
  return link?.kind === "web" ? link.url : null;
}
function webAddress(typed) {
  const text = typed.trim();
  if (!text || /\s/.test(text))
    return null;
  if (/^(https?:\/\/|mailto:)/i.test(text))
    return safeUrl(text);
  if (/^[^@/:]+@[^@/:]+\.[a-z]{2,}$/i.test(text))
    return safeUrl(`mailto:${text}`);
  const host = /^([a-z0-9-]+(?:\.[a-z0-9-]+)*)(?::\d+)?(?:[/?#].*)?$/i.exec(text)?.[1];
  if (!host)
    return null;
  if (host.toLowerCase() === "localhost")
    return safeUrl(`http://${text}`);
  return /\.[a-z][a-z0-9-]*$/i.test(host) ? safeUrl(`https://${text}`) : null;
}
var LINK_BADGE = { size: 20, right: 18, above: 14 };
var frameLinkRoom = (frame) => frame.link ? LINK_BADGE.right + LINK_BADGE.size / 2 + 4 : 0;

// ../math/dist/tableText.js
function evened(rows) {
  const width2 = rows.reduce((most, r) => Math.max(most, r.length), 1);
  return rows.map((r) => [...r, ...Array(width2 - r.length).fill("")]);
}
var RULE = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;
function markdownCells(line2) {
  const inner = line2.trim().replace(/^\|/, "");
  const cells = [""];
  for (let i = 0; i < inner.length; i++) {
    if (inner[i] === "\\" && i + 1 < inner.length && /[\\|]/.test(inner[i + 1])) {
      cells[cells.length - 1] += inner[++i];
    } else if (inner[i] === "|")
      cells.push("");
    else
      cells[cells.length - 1] += inner[i];
  }
  if (cells.length > 1 && !cells[cells.length - 1].trim())
    cells.pop();
  return cells.map((c) => c.trim().replace(/<br\s*\/?>/gi, "\n"));
}
function isMarkdownTableAt(lines, at) {
  const [titles, rule] = [lines[at], lines[at + 1]];
  return !!titles?.includes("|") && !!rule && rule.includes("-") && RULE.test(rule) && markdownCells(titles).length === markdownCells(rule).length;
}
function markdownTableAt(lines, at) {
  if (!isMarkdownTableAt(lines, at))
    return null;
  const rows = [markdownCells(lines[at])];
  let end = at + 2;
  while (end < lines.length && lines[end].includes("|") && lines[end].trim()) {
    rows.push(markdownCells(lines[end]));
    end += 1;
  }
  const width2 = rows[0].length;
  const wide = rows.findIndex((row) => row.slice(width2).some((words) => words.trim()));
  const aligned = markdownCells(lines[at + 1]).map((rule) => {
    if (!rule.endsWith(":"))
      return void 0;
    return rule.startsWith(":") ? "center" : "right";
  });
  return {
    rows: evened(rows.map((r) => r.slice(0, width2))),
    ...aligned.some(Boolean) ? { aligned } : {},
    lines: end - at,
    ...wide > 0 ? { wide } : {}
  };
}
var MERGED_LEFT = "<";
var MERGED_UP = "^";
function writtenAreas(rows) {
  const marks = /* @__PURE__ */ new Set([MERGED_LEFT, MERGED_UP]);
  if (!rows.some((row) => row.some((w) => marks.has(w)))) {
    return rows.map((row) => row.map((words) => ({ words })));
  }
  const owners = [];
  const areas = /* @__PURE__ */ new Map();
  rows.forEach((row, r) => {
    owners.push([]);
    row.forEach((words, c) => {
      const left = words === MERGED_LEFT && c > 0 ? owners[r][c - 1] : void 0;
      const up = words === MERGED_UP && r > 0 ? owners[r - 1][c] : void 0;
      const owner = left ?? up ?? `${r}:${c}`;
      owners[r][c] = owner;
      const area = areas.get(owner) ?? { bottom: r, right: c, cells: 0 };
      areas.set(owner, {
        bottom: Math.max(area.bottom, r),
        right: Math.max(area.right, c),
        cells: area.cells + 1
      });
    });
  });
  return rows.map((row, r) => row.map((words, c) => {
    if (marks.has(words))
      return { words: "" };
    const area = areas.get(`${r}:${c}`);
    const [down, across] = [area.bottom - r + 1, area.right - c + 1];
    return area.cells > 1 && down * across === area.cells ? { words, over: [down, across] } : { words };
  }));
}
var INLINE = new RegExp([
  "`([^`]+)`",
  "\\*\\*\\*([^*]+)\\*\\*\\*",
  "\\*\\*(.+?)\\*\\*",
  "~~(.+?)~~",
  "\\*([^\\s*](?:[^*]*[^\\s*])?)\\*",
  // (Round words, not in them: snake_case_names are names)
  "(?<![\\p{L}\\p{N}_])_([^\\s_](?:[^_]*[^\\s_])?)_(?![\\p{L}\\p{N}_])",
  "\\[([^[\\]]+)\\]\\(((?:[^\\s()]|\\([^\\s()]*\\))+)\\)"
].join("|"), "u");
var WRITTEN_MARKS = /&#(38|42|96|126|91|93|95|60|94);/g;
function markdownWords(written2) {
  const runs = [];
  const read = (text, look) => {
    let rest = text;
    for (let found = INLINE.exec(rest); found; found = INLINE.exec(rest)) {
      const [all, code, both, bold, strike, starred, scored, linked, url] = found;
      const italic = starred ?? scored;
      if (found.index > 0)
        runs.push({ ...look, text: rest.slice(0, found.index) });
      if (code !== void 0)
        runs.push({ ...look, code: true, text: code });
      else if (linked !== void 0) {
        const link = webLink(url);
        read(linked, link ? { ...look, link } : look);
      } else if (strike !== void 0)
        read(strike, { ...look, strike: true });
      else if (italic !== void 0)
        read(italic, { ...look, italic: true });
      else if (both !== void 0)
        read(both, { ...look, bold: true, italic: true });
      else
        read(bold, { ...look, bold: true });
      rest = rest.slice(found.index + all.length);
    }
    if (rest)
      runs.push({ ...look, text: rest });
  };
  read(written2, {});
  return formatted(runs.map((run2) => ({
    ...run2,
    text: run2.text.replace(WRITTEN_MARKS, (_, code) => String.fromCharCode(Number(code)))
  })));
}

// ../math/dist/names.js
var PORTAL_TITLE = {
  card: { fontSize: 14, bar: 38 },
  expanded: { fontSize: 13, bar: 36 },
  /** (As high as it is) */
  badge: { fontSize: 13, bar: null },
  /** Round the name, and the arrow at the other end of its line. */
  pad: 9,
  icon: 12,
  /** The tile before the name, with its icon. */
  tile: 22
};
function portalTile(el) {
  const { pad, tile } = PORTAL_TITLE;
  const { bar } = PORTAL_TITLE[el.portalStyle] ?? PORTAL_TITLE.card;
  const high = bar ?? el.height;
  if (el.width < 90 || el.height < tile + 4)
    return null;
  return { x: pad, y: (high - tile) / 2, size: tile };
}
var isBold = (el) => el.type === "portal" && el.portalStyle !== "badge";
var inkOf = (el) => isFrame(el) ? frameInk(el) : isDark(el.backgroundColor) ? "#ffffff" : "#1e1e1e";
function isDark(color) {
  const hex2 = /^#([0-9a-f]{6})$/i.exec(color ?? "")?.[1];
  if (!hex2)
    return false;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex2.slice(i, i + 2), 16));
  return 0.299 * r + 0.587 * g + 0.114 * b < 128;
}
var NAME = "#name";
var nameTextId = (id) => `${id}${NAME}`;
var names = /* @__PURE__ */ new WeakMap();
function nameText(el) {
  const made = names.get(el);
  if (made)
    return made;
  const said = isFrame(el) ? el.name : el.label;
  const text = typeof said === "string" ? said.replace(/\s+/g, " ").trim() : "";
  const bold = isBold(el);
  const own = Array.isArray(el.runs) ? el.runs.map((r) => r && typeof r === "object" ? { ...r, bold: r.bold ?? bold } : r) : [{ text, bold }];
  let runs = formatRange(textRuns({ text, runs: own }), { link: null });
  const { color } = rangeFormat(runs);
  if (color)
    runs = formatRange(runs, { color: null });
  const name = {
    id: nameTextId(el.id),
    type: "text",
    diagramId: el.diagramId,
    ...titleBox(el),
    angle: el.angle ?? 0,
    opacity: el.opacity,
    strokeColor: color ?? inkOf(el),
    backgroundColor: "transparent",
    fillStyle: "none",
    strokeWidth: 0,
    strokeStyle: "solid",
    roughness: 0,
    seed: el.seed,
    renderMode: el.renderMode,
    layerId: el.layerId,
    groupIds: [],
    isLocked: el.isLocked,
    isDeleted: el.isDeleted,
    boundElements: [],
    version: el.version,
    updatedAt: el.updatedAt,
    ...formatted(runs),
    fontFamily: "sans-serif",
    textAlign: "left",
    verticalAlign: "middle",
    containerId: el.id,
    autoResize: false
  };
  names.set(el, name);
  return name;
}
function titleBox(el) {
  if (isFrame(el)) {
    const { fontSize: fontSize2, height: height2, gap } = FRAME_TITLE;
    const width2 = Math.max(1, el.width - frameLinkRoom(el));
    return { x: el.x, y: el.y - gap - height2, width: width2, height: height2, fontSize: fontSize2, lineHeight: 1.25 };
  }
  const { pad, icon } = PORTAL_TITLE;
  const { fontSize, bar } = PORTAL_TITLE[el.portalStyle] ?? PORTAL_TITLE.card;
  const height = fontSize * 1.25;
  const tile = portalTile(el);
  const x = tile ? tile.x + tile.size + pad : pad;
  return {
    ...placedOn(el, {
      x,
      y: ((bar ?? el.height) - height) / 2,
      width: Math.max(1, el.width - x - pad * 2 - icon),
      height
    }),
    fontSize,
    lineHeight: 1.25
  };
}
function nameChange(el, change) {
  if (!("text" in change || "runs" in change || "strokeColor" in change))
    return {};
  const now = nameText(el);
  const next = { ...now, ...change };
  const bold = isBold(el);
  const own = next.strokeColor === inkOf(el) ? null : next.strokeColor;
  const { text, runs = [] } = formatted(formatRange(textRuns(next), { link: null }).map((r) => ({
    ...r,
    text: r.text.replace(/\s+/g, " "),
    ...own && !r.color ? { color: own } : {}
  })));
  const differing = textRuns({ text, runs }).map(({ bold: isIt = false, ...r }) => isIt === bold ? r : { ...r, bold: isIt });
  const plain = differing.every((r) => Object.keys(r).length === 1);
  return {
    ...text === now.text ? {} : isFrame(el) ? { name: text } : { label: text },
    ...plain && !el.runs ? {} : { runs: plain ? void 0 : differing }
  };
}
function nameRead(el, said) {
  const runs = textRuns(said);
  if (runs.some((r) => r.bold))
    return nameChange(el, formatted(runs));
  const now = textRuns(nameText(el));
  const plain = isBold(el) && now.length > 0 && !now.some((r) => r.bold);
  return nameChange(el, formatted(formatRange(runs, { bold: isBold(el) && !plain })));
}

// ../math/dist/colors.js
var STROKE_COLORS = [
  { value: "#1e1e1e", name: "Black" },
  { value: "#e03131", name: "Red" },
  { value: "#2f9e44", name: "Green" },
  { value: "#1971c2", name: "Blue" },
  { value: "#f08c00", name: "Orange" },
  { value: "#7048e8", name: "Violet" },
  { value: "#0c8599", name: "Teal" },
  { value: "#e64980", name: "Pink" },
  { value: "#868e96", name: "Grey" },
  { value: "#ffffff", name: "White" }
];
var BACKGROUND_COLORS = [
  { value: "#ffc9c9", name: "Light red" },
  { value: "#b2f2bb", name: "Light green" },
  { value: "#a5d8ff", name: "Light blue" },
  { value: "#ffec99", name: "Light yellow" },
  { value: "#ffd8a8", name: "Light orange" },
  { value: "#d0bfff", name: "Light violet" },
  { value: "#99e9f2", name: "Light teal" },
  { value: "#fcc2d7", name: "Light pink" },
  { value: "#e9ecef", name: "Light grey" },
  { value: "#ffffff", name: "White" }
];
var OTHERWISE = { gray: "grey", purple: "violet", cyan: "teal" };
function colorCalled(written2, of) {
  const said = written2.trim().toLowerCase();
  const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/.exec(said);
  if (short)
    return `#${short.slice(1).map((digit) => digit + digit).join("")}`;
  if (/^#[0-9a-f]{6}$/.test(said))
    return said;
  const name = said.replace(/[\s_-]+/g, " ").replace(/\w+/g, (word) => OTHERWISE[word] ?? word);
  const named = (swatches, as) => swatches.find((s) => s.name.toLowerCase() === as)?.value;
  const light = named(BACKGROUND_COLORS, `light ${name}`);
  return (of === "fill" ? light : void 0) ?? named(STROKE_COLORS, name) ?? named(BACKGROUND_COLORS, name) ?? light ?? null;
}

// ../math/dist/boxes.js
var BOX_CORNER = 12;

// ../llm/src/connector.ts
var SIGNS = {
  arrow: ["<", ">"],
  "triangle-outline": ["<|", "|>"],
  diamond: ["*", "*"],
  "diamond-outline": ["o", "o"],
  bar: ["|", "|"],
  one: ["||", "||"],
  many: ["}", "{"],
  "zero-or-one": ["|o", "o|"],
  "zero-or-many": ["}o", "o{"],
  "one-or-many": ["}|", "|{"]
};
var either = (side) => Object.values(SIGNS).map((signs) => signs[side]).sort((a, b) => b.length - a.length).map((sign) => sign.replace(/[|*{}]/g, "\\$&")).join("|");
var CONNECTOR = `(?:${either(0)})?(?:-\\.+-|-{2,}|={2,}|\\.{2,})(?:>+|${either(1)})?`;
var PARTS = new RegExp(`^(${either(0)})?(-\\.+-|-{2,}|={2,}|\\.{2,})(>+|${either(1)})?$`);
var headOf = (sign, side) => {
  if (!sign) return "none";
  const found = Object.entries(SIGNS).find(([, signs]) => signs[side] === sign);
  return found?.[0] ?? "arrow";
};
function readConnector(written2) {
  const parts = PARTS.exec(written2.trim());
  if (!parts) return null;
  return { heads: [headOf(parts[1], 0), headOf(parts[3], 1)], dashed: parts[2].includes(".") };
}
var connectorLook = ({
  heads: [startArrowhead, endArrowhead],
  dashed
}) => ({
  type: startArrowhead === "none" && endArrowhead === "none" ? "line" : "arrow",
  startArrowhead,
  endArrowhead,
  strokeStyle: dashed ? "dashed" : "solid"
});

// ../llm/src/labels.ts
var isNote = (el) => el.type === "rectangle" && el.stencil === "sticky-note";
function titleEnd(text) {
  let at = 0;
  for (const line2 of text.split("\n")) {
    if (listMarker(line2)) return text.slice(0, at).trim() ? text.slice(0, at).trimEnd().length : 0;
    at += line2.length + 1;
  }
  return text.length;
}
function trimmed(text, from, to) {
  const words = text.slice(from, to);
  const start = from + words.length - words.trimStart().length;
  return [start, Math.max(start, from + words.trimEnd().length)];
}
function nameRange(text) {
  const end = titleEnd(text);
  if (end > 0) return trimmed(text, 0, end);
  let at = 0;
  for (const line2 of text.split("\n")) {
    const marker = listMarker(line2);
    const words = trimmed(text, at + (marker?.length ?? 0), at + line2.length);
    if (words[1] > words[0]) {
      return marker?.kind === "number" ? trimmed(text, at, at + line2.length) : words;
    }
    at += line2.length + 1;
  }
  return [0, 0];
}
var labelName = (text) => text.slice(...nameRange(text));
function nameIn(el, text) {
  return (isNote(el) ? text?.trim() : text && labelName(text)) || null;
}

// ../llm/src/labelMarkdown.ts
var LINE_BREAKS = /<br\s*\/?>/gi;
var oneLine = (text) => text.replace(/\s+/g, " ").replace(/"/g, "'").trim();
function readLabel(written2) {
  return markdownWords(written2.trim().replace(LINE_BREAKS, "\n"));
}
function readName(written2) {
  const plain = /[*_~`[&<]/.test(written2) ? readLabel(written2).text : written2;
  return oneLine(plain) || oneLine(written2);
}
var nameKey = (name) => readName(name).toLowerCase();
var readDetails = (lines) => lines.map(markdownWords);
var joined = (lines) => formatted(lines.flatMap((line2, i) => [...i > 0 ? [{ text: "\n" }] : [], ...textRuns(line2)]));
function labelWith(name, lines) {
  const details = joined(lines);
  if (!details.text.trim()) return name;
  if (!name.text.trim() || nameKey(labelName(details.text)) === nameKey(name.text)) return details;
  return joined([name, details]);
}

// ../llm/src/stencils.ts
var STENCIL_KIND = {
  topic: "queue",
  "event-log": "queue",
  "dead-letter": "queue",
  message: "other",
  "message-bus": "queue",
  router: "service",
  splitter: "service",
  aggregator: "service",
  translator: "service",
  filter: "service",
  gateway: "service",
  cache: "datastore",
  "object-store": "datastore",
  "search-index": "datastore",
  warehouse: "datastore",
  "external-system": "external",
  person: "person",
  "web-client": "service",
  "mobile-client": "service",
  function: "service",
  "scheduled-job": "service",
  // General shapes: whatever a plain box would be
  pill: "service",
  parallelogram: "service",
  trapezoid: "service",
  hexagon: "service",
  pentagon: "service",
  octagon: "service",
  star: "service",
  cross: "service",
  cloud: "service",
  "speech-bubble": "service",
  subprocess: "service",
  document: "service",
  documents: "service",
  "manual-input": "service",
  step: "service",
  "arrow-right": "service",
  "arrow-left": "service",
  "arrow-up": "service",
  "arrow-down": "service",
  "arrow-both": "service",
  cube: "service",
  folder: "service",
  lifeline: "service",
  // …but these go round others, or beside them
  "titled-box": "other",
  brace: "other",
  // Never a component (canShowComponent): words beside the diagram
  "sticky-note": "other"
};
var isStencilId = (id) => typeof id === "string" && Object.hasOwn(STENCIL_KIND, id);

// ../llm/src/tables.ts
var inBold = (cell, bold) => ({
  ...cell,
  ...formatted(formatRange(textRuns(cell), { bold }))
});
function leftOut({ rows, wide }) {
  if (wide !== void 0) {
    const name = markdownWords(rows[wide].find((w) => w.trim()) ?? "").text.replace(/\s+/g, " ");
    const width3 = rows[0].length;
    return `its row "${name}" has more cells than its ${width3} title${width3 === 1 ? "" : "s"} (a | in a cell is written \\|)`;
  }
  const [height, width2] = [rows.length, rows[0].length];
  if (height * width2 <= TABLE.maxCells && width2 <= TABLE.maxColumns) return null;
  return `it's too big (${height} rows, ${width2} columns): a table has at most ${TABLE.maxCells} cells, in ${TABLE.maxColumns} columns`;
}
function gridFrom(rows, aligned, id) {
  const areas = writtenAreas(rows);
  const written2 = areas.map(
    (row) => row.map(({ words }, c) => {
      const side = aligned?.[c];
      return { ...markdownWords(words), ...side && side !== "left" ? { textAlign: side } : {} };
    })
  );
  const bold = (cell) => textRuns(cell).every((run2) => run2.bold || !run2.text.trim());
  const [titles, ...body] = written2;
  const header = titles.some((cell) => cell.text.trim());
  const lines = header ? [titles.map((cell) => inBold(cell, true)), ...body] : body;
  const grid = newGrid(
    id,
    { rows: Math.max(1, lines.length), columns: titles.length },
    { header: false, words: lines }
  );
  const merged2 = header ? areas : areas.slice(1);
  Object.assign(grid, mergeAreas(grid, merged2));
  if (header) Object.assign(grid, setHeader(grid, "row", true));
  const first = body.map((row) => row[0]).filter((c) => c.text.trim());
  const others = body.flatMap((row) => row.slice(1)).filter((c) => c.text.trim());
  const titled = first.length > 0 && first.every(bold) && others.length > 0 && !others.every(bold);
  return titled ? { ...grid, ...setHeader(grid, "column", true) } : grid;
}

// ../llm/src/tableLooks.ts
var noLooks = () => ({ table: {}, cells: [], widths: {}, heights: {} });
var LINES = ["all", "rows", "columns", "outline", "none"];
var FONTS = ["hand-drawn", "sans-serif", "serif", "rounded", "monospace"];
var SIDES = ["left", "center", "right"];
var HEIGHTS = ["top", "middle", "bottom"];
var TEXT = { least: 8, most: 200 };
var TRACK = { least: 18, most: 4e3 };
var oneOf = (values, same = {}) => ({
  read: (said) => {
    const word = same[said] ?? said;
    return values.includes(word) ? word : void 0;
  },
  help: values.join(", ")
});
var colorOf = (of) => ({
  read: (said) => colorCalled(said, of) ?? void 0,
  help: "a colour by its name (light red, blue, grey\u2026) or as #rrggbb"
});
var textSize = {
  read: (said) => {
    const size = /^\d+(\.\d+)?(px)?$/.test(said) ? Math.round(parseFloat(said)) : NaN;
    return size >= TEXT.least && size <= TEXT.most ? size : void 0;
  },
  help: `a number, ${TEXT.least} to ${TEXT.most}`
};
var yes = {
  read: (said) => ["", "yes", "on", "true"].includes(said) ? true : ["no", "off", "false"].includes(said) ? null : void 0,
  help: "yes or no"
};
var FONT = oneOf(FONTS, { code: "monospace", mono: "monospace", handwritten: "hand-drawn" });
var OF_CELLS = {
  fill: { field: "backgroundColor", ...colorOf("fill") },
  text: { field: "strokeColor", ...colorOf("stroke") },
  size: { field: "fontSize", ...textSize },
  font: { field: "fontFamily", ...FONT },
  align: { field: "textAlign", ...oneOf(SIDES, { centre: "center", middle: "center" }) },
  vertical: { field: "verticalAlign", ...oneOf(HEIGHTS, { center: "middle", centre: "middle" }) }
};
var OF_TABLE = {
  striped: { field: "striped", ...yes },
  compact: { field: "compact", ...yes },
  lines: { field: "lines", ...oneOf(LINES) },
  fill: { field: "backgroundColor", ...colorOf("fill") },
  border: { field: "strokeColor", ...colorOf("stroke") },
  size: { field: "fontSize", ...textSize },
  font: { field: "fontFamily", ...FONT }
};
var USUAL = /* @__PURE__ */ new Set(["none", "default", "usual", "normal", "transparent"]);
var nameOf = (said) => new Map(Object.entries(said).map(([name, { field }]) => [field, name]));
var CELL_NAMES = nameOf(OF_CELLS);
var TABLE_NAMES = nameOf(OF_TABLE);
var IS_LOOK = /^-\s*(?:style|widths|heights)\b/;
var LOOK_HELP = 'write it as - style row "Name": fill: light red (or column "Title", or "Row", "Title" for a cell, or - style: striped for all of it), or - widths: "Title" 200';
var missingTrack = ({ axis, name }) => typeof name === "number" ? `${axis} ${name}` : `${axis} called "${name}"`;
var NAMED = '("[^"]+"|\\d+)';
var OF_ONE = new RegExp(`^(row|column)\\s+${NAMED}$`);
var OF_CELL = new RegExp(`^(?:cell\\s+)?${NAMED}\\s*,\\s*${NAMED}$`);
var SIZE = new RegExp(`^${NAMED}\\s*[:=]?\\s*(\\d+(?:\\.\\d+)?|default)(?:px)?$`);
var nameIn2 = (said) => said.startsWith('"') ? readName(said.slice(1, -1)) : Number(said);
function readLook(line2) {
  const sizes = /^-\s*(widths|heights)\s*:\s*(.+)$/.exec(line2);
  if (sizes) return readSizes(sizes[1] === "widths" ? "column" : "row", sizes[2]);
  const found = /^-\s*style((?:\s|,|row|column|cell|\d|"[^"]*")*):\s*(.+)$/.exec(line2);
  if (!found) return null;
  const [, where, said] = found;
  const target = where.trim();
  const problems = [];
  const read = (known) => {
    const look = {};
    for (const part of said.split(",")) {
      const [, name, written2] = /^\s*([\w-]+)\s*(?::\s*|\s+|$)(.*?)\s*$/.exec(part) ?? [];
      const key = name?.toLowerCase();
      const of = key && Object.hasOwn(known, key) ? known[key] : void 0;
      if (!of) {
        problems.push(`"${part.trim()}" isn't one of ${Object.keys(known).join(", ")}`);
        continue;
      }
      const words = written2.toLowerCase().replace(/^"(.*)"$/, "$1");
      const value = of.read(words) ?? (USUAL.has(words) || words === "no" ? null : void 0);
      if (value === void 0) problems.push(`${key} is ${of.help}, not "${written2}"`);
      else look[of.field] = value;
    }
    return look;
  };
  if (!target) return { look: { of: "table", look: read(OF_TABLE) }, problems };
  const one = OF_ONE.exec(target);
  const cell = OF_CELL.exec(target);
  if (!one && !cell) {
    problems.push(
      `"style ${target}" is of row "\u2026", column "\u2026", or a cell: "its row", "its column"`
    );
    return { look: null, problems };
  }
  const place3 = one ? { [one[1]]: nameIn2(one[2]) } : { row: nameIn2(cell[1]), column: nameIn2(cell[2]) };
  return { look: { of: "cells", ...place3, look: read(OF_CELLS) }, problems };
}
function readSizes(axis, said) {
  const problems = [];
  const sizes = [];
  for (const part of said.match(/(?:"[^"]*"|[^,"])+/g) ?? []) {
    const found = SIZE.exec(part.trim());
    const size = found?.[2] === "default" ? null : Math.round(Number(found?.[2]));
    if (!found || size !== null && !(size >= TRACK.least && size <= TRACK.most)) {
      problems.push(
        `"${part.trim()}": write a ${axis} and its size, as "Name" 200 (${TRACK.least} to ${TRACK.most})`
      );
    } else sizes.push({ name: nameIn2(found[1]), size });
  }
  return { look: { of: "sizes", axis, sizes }, problems };
}
function looksOn(table, written2) {
  const { rows, columns } = tableLayout(table);
  const missing = [];
  const idOf = (axis, name) => {
    const tracks = axis === "row" ? rows : columns;
    const id = typeof name === "number" ? tracks[name - 1]?.id : trackNamed(table, name, axis)?.id ?? titleRow(table, axis, name);
    if (!id) missing.push({ axis, name });
    return id ?? null;
  };
  const looks = noLooks();
  for (const said of written2) {
    if (said.of === "table") Object.assign(looks.table, said.look);
    else if (said.of === "sizes") {
      for (const { name, size } of said.sizes) {
        const id = idOf(said.axis, name);
        if (!id) continue;
        if (said.axis === "row") looks.heights[id] = size;
        else looks.widths[id] = size ?? TABLE.column;
      }
    } else {
      const { row, column, look } = said;
      const place3 = {};
      if (row !== void 0) place3.row = idOf("row", row) ?? "";
      if (column !== void 0) place3.column = idOf("column", column) ?? "";
      if (place3.row !== "" && place3.column !== "") looks.cells.push({ ...place3, look });
    }
  }
  return { looks, missing };
}
function titleRow(table, axis, name) {
  const { rows, columns } = tableLayout(table);
  if (axis !== "row" || !rows[0]?.header) return void 0;
  return trackNamed(table, name, "column")?.id === columns[0].id ? rows[0].id : void 0;
}
var CELL = {
  textAlign: "left",
  verticalAlign: "middle"
};
var FIELDS = Array.from(CELL_NAMES.keys());
var usual = (table, field, value) => value === void 0 || value === null || field === "strokeColor" && value === "#1e1e1e" || field === "backgroundColor" && value === "transparent" || (field === "fontSize" || field === "fontFamily") && value === table[field] || (field === "textAlign" || field === "verticalAlign") && value === CELL[field];
var order = ({ row, column }) => row === void 0 ? 0 : column === void 0 ? 1 : 2;
function saidOfCells(table, said) {
  const { rows, columns } = tableLayout(table);
  const out = /* @__PURE__ */ new Map();
  for (const { row, column, look } of [...said].sort((a, b) => order(a) - order(b))) {
    for (const r of row === void 0 ? rows.map((t) => t.id) : [row]) {
      for (const c of column === void 0 ? columns.map((t) => t.id) : [column]) {
        if (isCovered(table, r, c)) continue;
        out.set(cellKey(r, c), { ...out.get(cellKey(r, c)), ...look });
      }
    }
  }
  return out;
}
var VALID = {
  striped: (v) => typeof v === "boolean",
  compact: (v) => typeof v === "boolean",
  lines: (v) => LINES.includes(v),
  backgroundColor: (v) => typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v),
  strokeColor: (v) => typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v),
  fontSize: (v) => typeof v === "number" && v >= TEXT.least && v <= TEXT.most,
  fontFamily: (v) => FONTS.includes(v),
  textAlign: (v) => SIDES.includes(v),
  verticalAlign: (v) => HEIGHTS.includes(v)
};
var valid = (look, names2) => Object.entries(look ?? {}).filter(
  ([field, value]) => names2.has(field) && (value === null || VALID[field](value))
);
var trackSize = (value) => typeof value === "number" && value >= TRACK.least && value <= TRACK.most;
var NEW_TABLE = {
  backgroundColor: TABLE.background,
  strokeColor: TABLE.stroke,
  fontSize: TABLE.fontSize,
  fontFamily: "sans-serif"
};
function withLook(table, look) {
  let next = table;
  for (const [field, value] of valid(look.table, TABLE_NAMES)) {
    if (field === "compact") next = { ...next, ...spacedTable(next, !!value) };
    else {
      const plain = value === null || value === false || field === "lines" && value === "all";
      next = { ...next, [field]: plain ? NEW_TABLE[field] : value };
    }
  }
  for (const [id, size] of Object.entries(look.widths ?? {})) {
    if (next.columns[id] && trackSize(size)) {
      next = { ...next, ...resizeTracks(next, "column", [id], size) };
    }
  }
  for (const [id, size] of Object.entries(look.heights ?? {})) {
    if (!next.rows[id]) continue;
    if (trackSize(size)) next = { ...next, ...resizeTracks(next, "row", [id], size) };
    else if (size === null) {
      const { min: _min, ...track } = next.rows[id];
      const rows = { ...next.rows, [id]: { ...track, size: cellSpace(next).row } };
      const { width: width2, height } = tableLayout({ ...next, rows });
      next = { ...next, rows, width: width2, height };
    }
  }
  const cells = {};
  for (const [key, said] of Object.entries(look.cells ?? {})) {
    const change = valid(said, CELL_NAMES).map(([field, value]) => [
      field,
      usual(next, field, value) ? void 0 : value
    ]);
    if (change.length > 0) cells[key] = Object.fromEntries(change);
  }
  return Object.keys(cells).length > 0 ? { ...next, ...changeCells(next, cells) } : next;
}
var withLooks = (table, looks) => withLook(table, { ...looks, cells: Object.fromEntries(saidOfCells(table, looks.cells)) });

// ../llm/src/serialize.ts
function readWrittenLink(written2) {
  const both = /^"([^"]+)"\s*[›>]\s*"([^"]+)"$/.exec(written2);
  if (both) return { title: both[1], shape: readName(both[2]) };
  const title = /^"(.+)"$/.exec(written2)?.[1];
  return title === void 0 ? null : { title };
}

// ../llm/src/deserialize.ts
function deserializeScene(markdown, outside) {
  const lines = markdown.split("\n");
  const ctx = new ParseContext(outside);
  let begun = false;
  for (let i = 0; i < lines.length; i++) {
    const line2 = lines[i];
    const trimmed2 = line2.trim();
    if (!trimmed2) continue;
    const headingMatch = trimmed2.match(/^(#{1,6})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const title = headingMatch[2];
      const first = !begun;
      begun = true;
      if (title === "Elements" || title === "Connections") continue;
      if (first || title.startsWith("Architecture:")) {
        ctx.rootTitle = title.replace("Architecture:", "").trim();
        continue;
      }
      ctx.pushDiagram(title, level);
      continue;
    }
    const rows = markdownTableAt(lines, i);
    begun ||= !!rows || trimmed2.startsWith("- ");
    if (rows) {
      ctx.addRows(rows);
      i += rows.lines - 1;
      continue;
    }
    if (/^-\s+\[frame\]/.test(trimmed2)) {
      ctx.last = null;
      continue;
    }
    const elementMatch = trimmed2.match(
      /^-\s+\[(\w+)\]\s+"([^"]+)"(?:\s+\(pattern:\s*([\w-]+)\))?(?:\s+\(icon:\s*([\w-]+)\))?(?:\s+→\s+(.+))?$/
    );
    if (elementMatch) {
      const type = elementMatch[1];
      const label = elementMatch[2];
      const pattern = elementMatch[3];
      const icon = elementMatch[4];
      const rest = elementMatch[5] ?? "";
      if (type === "portal") {
        const drillMatch = rest.match(/drills into "([^"]+)"/);
        ctx.addPortal(label, drillMatch?.[1] ?? null);
      } else {
        ctx.addShape(type, readLabel(label), icon, pattern);
      }
      continue;
    }
    const githubMatch = trimmed2.match(
      /^-\s+github:\s+([^/\s]+)\/([^\s@]+)(?:\s+@\s+([^\s(]+))?(?:\s+\(([^)]+)\))?$/
    );
    if (githubMatch) {
      ctx.setLastPortalGitHub({
        owner: githubMatch[1],
        repo: githubMatch[2],
        path: githubMatch[3] ?? "",
        ref: githubMatch[4] ?? "main"
      });
      continue;
    }
    const linkMatch = trimmed2.match(/^-\s+link:\s+(.+)$/);
    if (linkMatch) {
      if (ctx.last) ctx.last.link = linkMatch[1].trim();
      continue;
    }
    const look = readLook(trimmed2);
    if (look) {
      if (look.look) ctx.addLook(look.look);
      continue;
    }
    const inCell = readInCell(trimmed2);
    if (inCell) {
      ctx.putInCell(inCell);
      continue;
    }
    const textMatch = line2.match(/^\s*-\s+text:(?: (.*?))?\s*$/);
    if (textMatch) {
      const shape2 = ctx.last;
      if (shape2 && "type" in shape2) {
        (shape2.details ??= []).push(textMatch[1] ?? "");
      }
      continue;
    }
    const connection = readConnection(trimmed2);
    if (connection) {
      ctx.addConnection(connection);
      continue;
    }
  }
  return ctx.toScene();
}
var WRITTEN_END = '"([^"]+)"(?:\\s*[\u203A>]\\s*"([^"]+)")?';
var CONNECTION = new RegExp(
  // (A label can have a link in it, or brackets of its own)
  `^-\\s*${WRITTEN_END}\\s*(${CONNECTOR})(?:\\[((?:[^[\\]]|\\[[^[\\]]*\\])*)\\])?\\s*${WRITTEN_END}\\s*$`
);
function readConnection(line2) {
  const found = CONNECTION.exec(line2);
  if (!found) return null;
  const [, fromLabel, fromRow, arrow, label, toLabel, toRow] = found;
  return {
    fromLabel: readName(fromLabel),
    toLabel: readName(toLabel),
    label: label || null,
    look: readConnector(arrow),
    ...fromRow && { fromRow: readName(fromRow) },
    ...toRow && { toRow: readName(toRow) }
  };
}
var TRACK2 = '("[^"]+"|\\d+)';
var NAMES = '("[^"]+"(?:\\s*,\\s*"[^"]+")*)';
var IN_CELL = new RegExp(`^-\\s*in\\s+${TRACK2}\\s*,\\s*${TRACK2}\\s*:\\s*${NAMES}$`);
function readInCell(line2) {
  const found = IN_CELL.exec(line2);
  if (!found) return null;
  const track = (said) => said.startsWith('"') ? readName(said.slice(1, -1)) : Number(said);
  return {
    row: track(found[1]),
    column: track(found[2]),
    names: Array.from(found[3].matchAll(/"([^"]+)"/g), (m) => readName(m[1]))
  };
}
function cellNamed(table, { row, column }) {
  const { rows, columns } = tableLayout(table);
  const id = (axis, tracks, said) => {
    if (typeof said === "number") return tracks[said - 1]?.id;
    return trackNamed(table, said, axis)?.id;
  };
  const [r, c] = [id("row", rows, row), id("column", columns, column)];
  return r && c ? { row: r, column: c } : null;
}
var nextId = 1;
function genId() {
  return `parsed_${nextId++}`;
}
function tableGrid({ label, rows, aligned }) {
  const titles = label.split(" \xB7 ");
  return gridFrom(rows ?? [titles, titles.map(() => "")], aligned, genId);
}
var KEPT_SHAPES = /* @__PURE__ */ new Set(["ellipse", "diamond", "triangle", "cylinder", "queue"]);
var ParseContext = class {
  constructor(outside) {
    this.outside = outside;
    this.rootDiagramId = genId();
    this.currentDiagramId = this.rootDiagramId;
  }
  rootTitle = "Untitled";
  /** The nested sections, in order. Several can have the same title (on different levels). */
  diagrams = [];
  shapes = [];
  portals = [];
  connections = [];
  /** The element or connection last added: a `- link:` line under it is its link. */
  last = null;
  /** Ids of a diagram's shapes by their names (once all of them are read). */
  idsByName = /* @__PURE__ */ new Map();
  currentDiagramId;
  rootDiagramId;
  lastPortalId = null;
  diagramStack = [];
  pushDiagram(title, level) {
    while (this.diagramStack.length > 0) {
      const top = this.diagramStack[this.diagramStack.length - 1];
      if (top.level >= level) {
        this.diagramStack.pop();
      } else {
        break;
      }
    }
    const parentId = this.diagramStack.length > 0 ? this.diagramStack[this.diagramStack.length - 1].id : this.rootDiagramId;
    const id = genId();
    this.diagrams.push({ id, title, parentId, level });
    this.diagramStack.push({ id, level });
    this.currentDiagramId = id;
  }
  addShape(type, name, icon, pattern) {
    const stencil = type === "rectangle" && isStencilId(pattern) ? pattern : void 0;
    const called = nameIn({ type, stencil }, name.text) ?? name.text;
    const shape2 = {
      id: genId(),
      type,
      label: readName(called),
      name,
      diagramId: this.currentDiagramId,
      ...icon ? { icon } : {},
      ...stencil ? { stencil } : {}
    };
    this.shapes.push(shape2);
    this.last = shape2;
    this.lastPortalId = null;
  }
  /** The rows of the table just named; else of one named by its titles. */
  addRows({ rows, aligned }) {
    const last = this.last;
    if (!last || !("type" in last) || last.type !== "table" || last.rows) {
      const titles = rows[0].map((w) => markdownWords(w).text.trim()).filter(Boolean);
      this.addShape("table", { text: titles.join(" \xB7 ") || "Table" });
    }
    Object.assign(this.last, { rows, aligned });
  }
  putInCell(written2) {
    const last = this.last;
    if (last && "type" in last && last.type === "table") (last.inCells ??= []).push(written2);
  }
  addLook(written2) {
    const last = this.last;
    if (last && "type" in last && last.type === "table") (last.looks ??= []).push(written2);
  }
  addPortal(written2, targetTitle) {
    const id = genId();
    const label = readName(written2);
    const name = readLabel(written2);
    const portal = {
      id,
      label,
      name: name.text.trim() ? name : { text: label },
      targetDiagramTitle: targetTitle,
      githubLink: null,
      diagramId: this.currentDiagramId
    };
    this.portals.push(portal);
    this.last = portal;
    this.lastPortalId = id;
  }
  setLastPortalGitHub(link) {
    if (!this.lastPortalId) return;
    const portal = this.portals.find((p) => p.id === this.lastPortalId);
    if (portal) portal.githubLink = link;
  }
  addConnection(written2) {
    const connection = { ...written2, diagramId: this.currentDiagramId };
    this.connections.push(connection);
    this.last = connection;
  }
  /** A link as an element keeps it; nothing for what isn't an address or a diagram here. */
  linkOf(written2) {
    if (!written2) return {};
    const to = readWrittenLink(written2);
    if (!to) {
      const url = webAddress(written2);
      return url ? { link: url } : {};
    }
    const called = [
      ...this.diagrams.filter((d) => d.title === to.title).map((d) => d.id),
      ...to.title === this.rootTitle ? [this.rootDiagramId] : []
    ];
    for (const id of to.shape === void 0 ? [] : called) {
      const shape2 = this.idsByName.get(id)?.get(to.shape);
      if (shape2) return { link: diagramLink(id, shape2) };
    }
    const link = called.length > 0 ? diagramLink(called[0]) : this.outside?.(to);
    return link ? { link } : {};
  }
  toScene() {
    const now = Date.now();
    const baseProps = {
      angle: 0,
      opacity: 100,
      strokeColor: "#1e1e1e",
      backgroundColor: "transparent",
      fillStyle: "none",
      strokeWidth: 2,
      strokeStyle: "solid",
      roughness: 1,
      seed: Math.floor(Math.random() * 1e5),
      renderMode: "sketchy",
      layerId: "default",
      groupIds: [],
      isLocked: false,
      isDeleted: false,
      boundElements: [],
      version: 1,
      updatedAt: now
    };
    const labelToId = this.idsByName;
    for (const { diagramId, label, id } of [...this.shapes, ...this.portals]) {
      const here = labelToId.get(diagramId) ?? /* @__PURE__ */ new Map();
      here.set(label, id);
      labelToId.set(diagramId, here);
    }
    const elements = [];
    const allDiagrams = [];
    allDiagrams.push({
      id: this.rootDiagramId,
      projectId: "project_1",
      parentDiagramId: null,
      parentPortalId: null,
      title: this.rootTitle,
      viewBackgroundColor: "#ffffff",
      gridEnabled: true,
      gridSize: 20,
      renderMode: "sketchy",
      layers: [{ id: "default", name: "Default", isVisible: true, isLocked: false, opacity: 100, order: 0 }],
      createdBy: "system",
      createdAt: now,
      updatedAt: now
    });
    for (const d of this.diagrams) {
      allDiagrams.push({
        id: d.id,
        projectId: "project_1",
        parentDiagramId: d.parentId,
        parentPortalId: null,
        title: d.title,
        viewBackgroundColor: "#ffffff",
        gridEnabled: true,
        gridSize: 20,
        renderMode: "sketchy",
        layers: [{ id: "default", name: "Default", isVisible: true, isLocked: false, opacity: 100, order: 0 }],
        createdBy: "system",
        createdAt: now,
        updatedAt: now
      });
    }
    const tablesNamed = new Set(this.shapes.filter((s) => s.type === "table").map((s) => s.id));
    const inCells = /* @__PURE__ */ new Set();
    const cellsOf2 = (s) => (s.inCells ?? []).map((written2) => ({
      written: written2,
      // (A shape is in one cell, and a table isn't in another's)
      ids: written2.names.flatMap((name) => {
        const id = labelToId.get(s.diagramId)?.get(name);
        if (!id || inCells.has(id) || tablesNamed.has(id)) return [];
        inCells.add(id);
        return [id];
      })
    }));
    const held = new Map(this.shapes.map((s) => [s.id, cellsOf2(s)]));
    const looksSaid = /* @__PURE__ */ new Map();
    const placed2 = /* @__PURE__ */ new Map();
    const shapes = [...this.shapes].sort(
      (a, b) => Number(inCells.has(a.id)) - Number(inCells.has(b.id))
    );
    let tableY = 100 + Math.ceil((this.shapes.length + this.portals.length) / 4) * 150 + 100;
    let col = 0;
    let row = 0;
    const GRID_X = 250;
    const GRID_Y = 150;
    const WIDTH = 180;
    const TALLEST = 110;
    const next = () => {
      const at = { x: 100 + col * GRID_X, y: 100 + row * GRID_Y };
      col++;
      if (col >= 4) {
        col = 0;
        row++;
      }
      return at;
    };
    for (const s of shapes) {
      const { x, y } = placed2.get(s.id) ?? (s.type === "table" ? { x: 100, y: tableY } : next());
      if (s.type === "table") {
        let table = {
          ...baseProps,
          ...tableGrid(s),
          id: s.id,
          type: "table",
          diagramId: s.diagramId,
          x,
          y,
          strokeColor: TABLE.stroke,
          backgroundColor: TABLE.background,
          fillStyle: "solid",
          strokeWidth: 1,
          fontSize: TABLE.fontSize,
          fontFamily: "sans-serif",
          boundElements: [],
          ...this.linkOf(s.link)
        };
        if (s.looks) {
          const { looks } = looksOn(table, s.looks);
          looksSaid.set(s.id, looks);
          table = withLooks(table, looks);
        }
        const cells = held.get(s.id).flatMap(({ written: written2, ids }) => {
          const cell = cellNamed(table, written2);
          return cell && ids.length > 0 ? [{ cell, ids }] : [];
        });
        for (const { cell, ids } of cells) {
          table = withCellSize(table, cell, {
            width: WIDTH + 2 * CELL_ROOM,
            height: ids.length * (TALLEST + CELL_ROOM) + CELL_ROOM
          });
        }
        for (const { cell, ids } of cells) {
          const at = cellBox(table, cell);
          ids.forEach(
            (id, i) => placed2.set(id, {
              x: x + at.x + CELL_ROOM,
              y: y + at.y + CELL_ROOM + i * (TALLEST + CELL_ROOM)
            })
          );
        }
        elements.push(table);
        tableY += table.height + 100;
        continue;
      }
      if (s.type === "text") {
        const words = {
          ...baseProps,
          id: s.id,
          type: "text",
          diagramId: s.diagramId,
          x,
          y,
          width: WIDTH,
          height: 20,
          ...labelWith(s.name, readDetails(s.details ?? [])),
          fontSize: 16,
          fontFamily: "sans-serif",
          textAlign: "left",
          verticalAlign: "top",
          containerId: null,
          lineHeight: 1.25,
          ...this.linkOf(s.link)
        };
        elements.push(words);
        continue;
      }
      const kept = KEPT_SHAPES.has(s.type);
      const el = {
        ...baseProps,
        id: s.id,
        type: kept ? s.type : "rectangle",
        diagramId: s.diagramId,
        x,
        y,
        width: WIDTH,
        height: s.type === "cylinder" ? TALLEST : 80,
        ...kept ? {} : { roundness: BOX_CORNER },
        ...s.icon ? { icon: s.icon } : {},
        ...s.stencil ? { stencil: s.stencil } : {},
        ...this.linkOf(s.link)
      };
      elements.push(el);
      const textId = genId();
      const text = {
        ...baseProps,
        id: textId,
        type: "text",
        diagramId: s.diagramId,
        x: x + 10,
        y: y + 20,
        width: 160,
        height: 40,
        ...labelWith(s.name, readDetails(s.details ?? [])),
        fontSize: 16,
        fontFamily: "sans-serif",
        textAlign: "center",
        verticalAlign: "middle",
        containerId: s.id,
        lineHeight: 1.25
      };
      elements.push(text);
      el.boundElements = [{ id: textId, type: "text" }];
    }
    const opened = /* @__PURE__ */ new Set();
    const sectionFor = (portal) => {
      const titled = this.diagrams.filter((d) => d.title === portal.targetDiagramTitle);
      const under = titled.filter((d) => d.parentId === portal.diagramId);
      const section = under.find((d) => !opened.has(d.id)) ?? under[0] ?? titled.find((d) => !opened.has(d.id)) ?? titled[0];
      if (section) opened.add(section.id);
      return section?.id ?? "";
    };
    for (const p of this.portals) {
      const { x, y } = placed2.get(p.id) ?? next();
      const portal = {
        ...baseProps,
        id: p.id,
        type: "portal",
        diagramId: p.diagramId,
        x,
        y,
        width: 180,
        height: 80,
        targetDiagramId: sectionFor(p),
        label: p.label,
        thumbnailDataUrl: null,
        portalStyle: "card",
        githubLink: p.githubLink,
        ...this.linkOf(p.link)
      };
      elements.push({ ...portal, ...nameRead(portal, p.name) });
    }
    const rowAt = (id, name) => {
      const table = name ? elements.find((el) => el.id === id) : void 0;
      const track = table && isTable(table) && trackNamed(table, name);
      return track ? { track } : {};
    };
    for (const c of this.connections) {
      const joins = (names2) => !!names2?.has(c.fromLabel) && names2.has(c.toLabel);
      const diagramId = joins(labelToId.get(c.diagramId)) ? c.diagramId : [...labelToId].find(([, names2]) => joins(names2))?.[0];
      if (diagramId === void 0) continue;
      const fromId = labelToId.get(diagramId).get(c.fromLabel);
      const toId = labelToId.get(diagramId).get(c.toLabel);
      const arrowId = genId();
      const arrow = {
        ...baseProps,
        id: arrowId,
        ...connectorLook(c.look),
        diagramId,
        x: 0,
        y: 0,
        width: 0,
        height: 0,
        points: [
          [0, 0],
          [100, 0]
        ],
        startBinding: { elementId: fromId, gap: 5, ...rowAt(fromId, c.fromRow) },
        endBinding: { elementId: toId, gap: 5, ...rowAt(toId, c.toRow) },
        routingMode: "straight",
        ...this.linkOf(c.link)
      };
      elements.push(arrow);
      if (c.label) {
        const textId = genId();
        const text = {
          ...baseProps,
          id: textId,
          type: "text",
          diagramId,
          x: 0,
          y: 0,
          width: 100,
          height: 20,
          ...readLabel(c.label),
          fontSize: 14,
          fontFamily: "sans-serif",
          textAlign: "center",
          verticalAlign: "middle",
          containerId: arrowId,
          lineHeight: 1.25
        };
        elements.push(text);
        arrow.boundElements = [{ id: textId, type: "text" }];
      }
      const fromEl = elements.find((e) => e.id === fromId);
      const toEl = elements.find((e) => e.id === toId);
      if (fromEl) fromEl.boundElements.push({ id: arrowId, type: "arrow" });
      if (toEl) toEl.boundElements.push({ id: arrowId, type: "arrow" });
    }
    for (const d of allDiagrams) {
      if (!d.parentDiagramId) continue;
      const portal = elements.find(
        (el) => el.type === "portal" && el.targetDiagramId === d.id
      );
      if (portal) d.parentPortalId = portal.id;
    }
    return {
      diagrams: allDiagrams,
      elements,
      rootDiagramId: this.rootDiagramId,
      ...looksSaid.size > 0 ? { looks: looksSaid } : {}
    };
  }
};

// ../llm/src/check.ts
var SHAPE_TYPES = /* @__PURE__ */ new Set([
  "rectangle",
  "ellipse",
  "diamond",
  "triangle",
  "cylinder",
  "queue",
  "table",
  "text"
]);
var LOOK_UNDER = "how a table looks goes under a [table] and its rows";
var LINKED_WORDS = /\[([^[\]]+)\]\(([^\s()]+)\)/g;
function checkMarkdown(markdown, outside) {
  const problems = [];
  const patterns = new Set(Object.keys(STENCIL_KIND));
  const levels = [/* @__PURE__ */ new Map()];
  const headings = /* @__PURE__ */ new Set();
  const drills = [];
  const links = [];
  const titled = /* @__PURE__ */ new Map();
  const connections = [];
  const tables = [/* @__PURE__ */ new Map()];
  const rowEnds = [];
  const inCells = [];
  const sizes = [/* @__PURE__ */ new Map()];
  let lastGrid = null;
  let lastTable = null;
  let textless = null;
  let section = null;
  let begun = false;
  const lines = markdown.split("\n");
  lines.forEach((raw, i) => {
    const line2 = i + 1;
    const text = raw.trim();
    begun ||= text.startsWith("- ");
    const heading = /^(#{1,6})\s+(.*)$/.exec(text);
    if (heading) {
      const title = heading[2].trim();
      const first = !begun;
      begun = true;
      if (/^elements$/i.test(title)) section = "elements";
      else if (/^connections$/i.test(title)) section = "connections";
      else {
        section = null;
        if (!/^Architecture:/i.test(title) && !first) {
          levels.push(/* @__PURE__ */ new Map());
          tables.push(/* @__PURE__ */ new Map());
          sizes.push(/* @__PURE__ */ new Map());
        }
        lastTable = null;
        const name = title.replace(/^Architecture:\s*/i, "");
        headings.add(name);
        titled.set(name, [...titled.get(name) ?? [], levels.length - 1]);
      }
      return;
    }
    const link = section && /^-\s*link:\s*(.+)$/.exec(text)?.[1].trim();
    if (link) {
      const to = readWrittenLink(link);
      if (to) links.push({ ...to, line: line2 });
      else if (!webAddress(link)) {
        problems.push({ line: line2, message: `link to ${link}: not a web address (left out)` });
      }
      return;
    }
    for (const [, words, to] of section ? text.matchAll(LINKED_WORDS) : []) {
      if (webLink(to)) continue;
      const message = `"${words}" links to ${to}: not a web address, as https://\u2026 (left out)`;
      problems.push({ line: line2, message });
    }
    if (section === "elements" && /^-\s*text:/.test(text)) {
      if (textless) problems.push({ line: line2, message: `${textless} (left out)` });
      return;
    }
    if (section === "elements" && IS_LOOK.test(text)) {
      const read = readLook(text);
      const wrong = read ? read.problems : [LOOK_HELP];
      if (!lastTable) problems.push({ line: line2, message: `${LOOK_UNDER} (left out)` });
      else {
        for (const message of wrong) problems.push({ line: line2, message: `${message} (left out)` });
        const missing = read?.look && lastGrid ? looksOn(lastGrid, [read.look]).missing : [];
        for (const track of missing) {
          const message = `"${lastTable}" has no ${missingTrack(track)} (left out)`;
          problems.push({ line: line2, message });
        }
      }
      return;
    }
    const inCell = section === "elements" ? readInCell(text) : null;
    if (inCell) {
      if (lastTable) inCells.push({ ...inCell, table: lastTable, line: line2, level: levels.length - 1 });
      else problems.push({ line: line2, message: '"in" goes under a [table] and its rows (left out)' });
      return;
    }
    if (section === "elements") {
      const el = /^-\s*\[(\w[\w-]*)\]\s*"([^"]+)"(.*)$/.exec(text);
      if (!el) return;
      const [, type, written2, rest] = el;
      const name = readName(written2);
      lastTable = type === "table" ? name : null;
      lastGrid = null;
      textless = type === "portal" ? `"${name}" is a system, which has no room for text under its name` : type === "table" ? `"${name}" is a table: text goes in its cells` : null;
      if (type === "frame") {
        problems.push({ line: line2, message: `"${name}": frames aren't drawn from Markdown (left out)` });
        return;
      }
      if (type !== "portal" && !SHAPE_TYPES.has(type)) {
        problems.push({ line: line2, message: `"${name}": unknown type [${type}] (drawn as a box)` });
      }
      if (type === "table") {
        let next = i + 1;
        while (/^\s*(-\s*link:.*)?$/.test(lines[next] ?? "-")) next += 1;
        const written3 = markdownTableAt(lines, next);
        const rows = written3?.rows ?? [];
        const missing = written3 && leftOut(written3);
        if (missing) {
          problems.push({ line: line2, message: `"${name}": ${missing}; the rest is left out` });
        }
        let n = 0;
        if (written3 && !missing) {
          lastGrid = gridFrom(rows, written3.aligned, () => `${++n}`);
        }
        const words = rows.flat().map((w) => readName(w));
        tables[levels.length - 1].set(name, new Set(words));
        const titled2 = rows[0]?.some((w) => markdownWords(w).text.trim());
        sizes[levels.length - 1].set(name, [rows.length - (titled2 ? 0 : 1), rows[0]?.length ?? 0]);
        if (!isMarkdownTableAt(lines, next)) {
          problems.push({
            line: line2,
            message: `"${name}": no rows (write them as a Markdown table on the lines under it)`
          });
        }
      }
      const pattern = /\(pattern:\s*([\w-]+)\)/.exec(rest)?.[1];
      if (pattern && !patterns.has(pattern)) {
        problems.push({
          line: line2,
          message: `"${name}": unknown pattern "${pattern}" (drawn as a plain box); patterns: ${[...patterns].join(", ")}`
        });
      }
      if (pattern && type !== "rectangle") {
        problems.push({ line: line2, message: `"${name}": a pattern only applies to [rectangle]` });
      }
      const defined = levels[levels.length - 1];
      if (defined.has(name)) {
        problems.push({
          line: line2,
          message: `"${name}" is defined twice on this level (also line ${defined.get(name)}): connections can only reach one of them; name them apart`
        });
      } else {
        defined.set(name, line2);
      }
      const drill = /drills into\s*"([^"]+)"/.exec(rest)?.[1];
      if (drill) drills.push({ title: drill, line: line2 });
    } else if (section === "connections") {
      const c = readConnection(text);
      if (!c) return;
      const level = levels.length - 1;
      connections.push({ from: c.fromLabel, to: c.toLabel, line: line2, level });
      if (c.fromRow) rowEnds.push({ table: c.fromLabel, row: c.fromRow, line: line2, level });
      if (c.toRow) rowEnds.push({ table: c.toLabel, row: c.toRow, line: line2, level });
    }
  });
  for (const c of connections) {
    const names2 = [c.from, c.to];
    if (names2.every((n) => levels[c.level].has(n))) continue;
    if (levels.some((level) => names2.every((n) => level.has(n)))) continue;
    const undefinedNames = names2.filter((n) => !levels.some((level) => level.has(n)));
    for (const name of undefinedNames) {
      problems.push({
        line: c.line,
        message: `connection to "${name}", which isn't defined (dropped)`
      });
    }
    if (undefinedNames.length === 0) {
      const away = names2.find((n) => !levels[c.level].has(n));
      problems.push({
        line: c.line,
        message: `connection to "${away}", which is on another level (dropped): connect the system it's in, or add "${away}" to this level's Elements too`
      });
    }
  }
  for (const { table, row, line: line2, level } of rowEnds) {
    const at = levels[level].has(table) ? level : levels.findIndex((names2) => names2.has(table));
    if (at < 0 || tables[at].get(table)?.has(row)) continue;
    const why = tables[at].has(table) ? `has no row called "${row}"` : "is not a table";
    problems.push({
      line: line2,
      message: `connection to "${table}" \u203A "${row}": "${table}" ${why} (joined to it as a whole)`
    });
  }
  for (const { table, row, column, names: names2, line: line2, level } of inCells) {
    const [rows, columns] = sizes[level].get(table);
    for (const [what, said, count] of [
      ["row", row, rows],
      ["column", column, columns]
    ]) {
      const known = typeof said === "number" ? said >= 1 && said <= count : tables[level].get(table).has(said);
      if (known) continue;
      const called = typeof said === "number" ? `${what} ${said}` : `${what} called "${said}"`;
      problems.push({ line: line2, message: `"${table}" has no ${called} (what's in it goes beside it)` });
    }
    for (const name of names2.filter((n) => !levels[level].has(n))) {
      problems.push({
        line: line2,
        message: `"${name}" isn't defined on this level, so it's in no cell of "${table}"`
      });
    }
  }
  for (const d of drills) {
    if (!headings.has(d.title)) {
      problems.push({
        line: d.line,
        message: `drills into "${d.title}", but no "## ${d.title}" section follows`
      });
    }
  }
  for (const l of links) {
    if (!headings.has(l.title)) {
      if (outside?.(l)) continue;
      problems.push({ line: l.line, message: `link to "${l.title}", which no diagram is called` });
    } else if (l.shape && !titled.get(l.title).some((level) => levels[level].has(l.shape))) {
      problems.push({
        line: l.line,
        message: `link to "${l.shape}", which isn't on "${l.title}" (it goes to the diagram)`
      });
    }
  }
  return problems.sort((a, b) => a.line - b.line);
}

// ../export/src/layoutScene.ts
var dagreNs = __toESM(require_dagre(), 1);

// ../export/src/packRows.ts
var GAP = 80;
var SHAPE = 1.6;
var MUCH = 0.75;
var outOfShape = ({ width: width2, height }) => {
  const ratio = width2 / Math.max(1, height) / SHAPE;
  return Math.max(ratio, 1 / ratio);
};
function packRows(blocks, asIs, loose = 0) {
  const enough = blocks.length > 3 ? 1.8 : 3;
  const always = loose >= 3 && blocks.length > loose;
  if (blocks.length < 2 || outOfShape(asIs) < enough && !always) return null;
  const area = blocks.reduce((sum, b) => sum + (b.width + GAP) * (b.height + GAP), 0);
  const widest = Math.max(...blocks.map((b) => b.width));
  const rowWidth = Math.max(widest, Math.sqrt(area * SHAPE) - GAP);
  const at = [];
  const whole = { width: 0, height: 0 };
  let taken = [{ x: 0, y: 0 }];
  const singles = blocks.slice(blocks.length - loose);
  for (const block of blocks.slice(0, blocks.length - loose)) {
    let best = null;
    const row = at[at.length - 1]?.y ?? 0;
    taken.forEach(({ x: x2 }, i) => {
      if (x2 > 0 && x2 + block.width > rowWidth + 0.01) return;
      let y2 = Math.max(row, taken[i].y);
      for (let k = i + 1; k < taken.length && taken[k].x < x2 + block.width; k++)
        y2 = Math.max(y2, taken[k].y);
      if (!best || y2 < best.y - 0.01) best = { x: x2, y: y2 };
    });
    const { x, y } = best;
    at.push({ x, y });
    whole.width = Math.max(whole.width, x + block.width);
    whole.height = Math.max(whole.height, y + block.height);
    const [end, down] = [x + block.width + GAP, y + block.height + GAP];
    const after = [...taken].reverse().find((t) => t.x <= end).y;
    taken = [
      ...taken.filter((t) => t.x < x),
      { x, y: down },
      { x: end, y: after },
      ...taken.filter((t) => t.x > end)
    ].filter((t, i, all) => i === 0 || Math.abs(t.y - all[i - 1].y) > 0.01);
  }
  if (singles.length > 0) {
    const widths = singles.map((b) => b.width).sort((a, b) => a - b);
    const cell = {
      width: widths[Math.floor((widths.length - 1) * 0.85)] + GAP,
      height: Math.max(...singles.map((b) => b.height)) + GAP
    };
    const columns = Math.max(1, Math.floor((rowWidth + GAP + 0.01) / cell.width));
    const freeFrom = Array.from({ length: columns }, (_, c) => {
      const [x, end] = [c * cell.width, (c + 1) * cell.width - GAP];
      return Math.max(
        ...taken.filter((t, i) => t.x < end && (taken[i + 1]?.x ?? Infinity) > x).map((t) => t.y)
      );
    });
    let next = 0;
    for (let y = Math.min(...freeFrom); next < singles.length; y += cell.height) {
      for (let c = 0; c < columns && next < singles.length; c++) {
        const { width: width2, height } = singles[next];
        const across = Math.min(columns, Math.ceil((width2 + GAP / 3) / cell.width));
        const free = freeFrom.slice(c, c + across);
        if (free.length < across || free.some((from) => from > y + 0.01)) continue;
        next += 1;
        at.push({ x: c * cell.width, y });
        whole.width = Math.max(whole.width, c * cell.width + width2);
        whole.height = Math.max(whole.height, y + height);
        c += across - 1;
      }
    }
  }
  return always || outOfShape(whole) < outOfShape(asIs) * MUCH ? at : null;
}

// ../export/src/settle.ts
var BESIDE = 50;
var PAST = 24;
var PASSING2 = 14;
var MOST_PAST = 24;
var MOST_LANES = 3;
var COLUMN = 80;
var ROUND_LABEL = 70;
var LANE = 20;
var PORT = 30;
var SIDE = 0.76;
var LOOP_OUT = 24;
var MOST_LABELS = 5;
function settle(shapes, edges, direction) {
  const across = direction === "LR" || direction === "RL";
  const beside = /* @__PURE__ */ new Map();
  for (const { from, to, label } of edges) {
    if (from !== to) continue;
    const out = across ? LOOP_OUT + (label?.height ?? 0) / 2 : label?.width ?? LOOP_OUT;
    beside.set(from, Math.max(beside.get(from) ?? 0, out));
  }
  const nodes = shapes.map((n) => {
    const out = 2 * (beside.get(n.id) ?? 0);
    return across ? { ...n, height: n.height + out } : { ...n, width: n.width + out };
  });
  const groups = groupsOf(nodes, edges).map((group) => {
    const at = settleGroup(
      group.nodes.map((n) => ({
        id: n.id,
        main: across ? n.x : n.y,
        cross: across ? n.y : n.x,
        long: across ? n.width : n.height,
        wide: across ? n.height : n.width,
        was: n.was
      })),
      group.edges.map((e) => ({
        from: e.from,
        to: e.to,
        points: (e.points ?? []).map((p) => across ? [p.x, p.y] : [p.y, p.x]),
        label: {
          long: (across ? e.label?.width : e.label?.height) ?? 0,
          wide: (across ? e.label?.height : e.label?.width) ?? 0
        }
      }))
    );
    const boxes = group.nodes.map((n) => {
      const { main: main2, cross } = at.get(n.id);
      const [x2, y2] = across ? [main2, cross] : [cross, main2];
      return { ...n, x: x2 - n.width / 2, y: y2 - n.height / 2 };
    });
    const x = Math.min(...boxes.map((b) => b.x));
    const y = Math.min(...boxes.map((b) => b.y));
    return {
      boxes: boxes.map((b) => ({ id: b.id, x: b.x - x, y: b.y - y })),
      width: Math.max(...boxes.map((b) => b.x + b.width)) - x,
      height: Math.max(...boxes.map((b) => b.y + b.height)) - y
    };
  });
  const ordered = [
    ...groups.filter((g) => g.boxes.length > 1),
    ...groups.filter((g) => g.boxes.length === 1)
  ];
  const strip = [];
  let along = 0;
  for (const g of ordered) {
    strip.push(across ? { x: 0, y: along } : { x: along, y: 0 });
    along += (across ? g.height : g.width) + BESIDE;
  }
  const widest = Math.max(0, ...ordered.map((g) => across ? g.width : g.height));
  const asIs = across ? { width: widest, height: along - BESIDE } : { width: along - BESIDE, height: widest };
  const loose = ordered.filter((g) => g.boxes.length === 1).length;
  const rows = packRows(ordered, asIs, loose) ?? strip;
  const result = /* @__PURE__ */ new Map();
  ordered.forEach((g, i) => {
    for (const b of g.boxes) {
      const out = beside.get(b.id) ?? 0;
      const [x, y] = [b.x + rows[i].x, b.y + rows[i].y];
      result.set(b.id, across ? { x, y: y + out } : { x: x + out, y });
    }
  });
  return result;
}
function groupsOf(nodes, edges) {
  const parent = new Map(nodes.map((n) => [n.id, n.id]));
  const rootOf = (id) => {
    let at = id;
    while (parent.get(at) !== at) {
      parent.set(at, parent.get(parent.get(at)));
      at = parent.get(at);
    }
    return at;
  };
  const real = edges.filter((e) => e.from !== e.to && parent.has(e.from) && parent.has(e.to));
  for (const e of real) parent.set(rootOf(e.from), rootOf(e.to));
  const groups = /* @__PURE__ */ new Map();
  for (const n of nodes) {
    const root = rootOf(n.id);
    if (!groups.has(root)) groups.set(root, { nodes: [], edges: [] });
    groups.get(root).nodes.push(n);
  }
  for (const e of real) groups.get(rootOf(e.from)).edges.push(e);
  return Array.from(groups.values());
}
function settleGroup(nodes, edges) {
  const columns = [];
  const columnOf = /* @__PURE__ */ new Map();
  const itemOf = /* @__PURE__ */ new Map();
  for (const n of [...nodes].sort((a, b) => a.main - b.main)) {
    let last = columns[columns.length - 1];
    if (!last || n.main - last.main > 1)
      columns.push(last = { main: n.main, long: 0, items: [] });
    const item = { id: n.id, size: n.wide, at: n.cross, joined: [], was: n.was };
    last.long = Math.max(last.long, n.long);
    last.items.push(item);
    itemOf.set(n.id, item);
    columnOf.set(n.id, columns.length - 1);
  }
  const busy = /* @__PURE__ */ new Map();
  const sideKey = (id, right) => `${id}\0${right}`;
  const spans = edges.filter((e) => columnOf.get(e.from) !== columnOf.get(e.to)).map((e) => {
    const forward = columnOf.get(e.from) < columnOf.get(e.to);
    const [left, right] = forward ? [e.from, e.to] : [e.to, e.from];
    for (const key of [sideKey(left, true), sideKey(right, false)])
      busy.set(key, (busy.get(key) ?? 0) + 1);
    return { ...e, left, right };
  });
  const turnsIn = columns.map(() => []);
  const links = columns.map(() => []);
  for (const { left, right, points, label } of spans) {
    const [from, to] = [columnOf.get(left), columnOf.get(right)];
    const [a, b] = [itemOf.get(left), itemOf.get(right)];
    const byLeft = busy.get(sideKey(left, true)) > busy.get(sideKey(right, false));
    turnsIn[byLeft ? from : to - 1].push({ a, b, label, by: byLeft ? b : a });
    const weight = 1 / Math.max(1, Math.min(3, to - from));
    a.joined.push({ item: b, weight });
    b.joined.push({ item: a, weight });
    const straightFrom = byLeft ? b : a;
    let last = a;
    for (let c = from + 1; c < to; c++) {
      const past = {
        id: null,
        size: 2,
        at: crossAt(points, columns[c].main) ?? (a.at + b.at) / 2,
        joined: [{ item: straightFrom, weight: 4 }],
        was: straightFrom.was
      };
      columns[c].items.push(past);
      links[c - 1].push([last, past]);
      last = past;
      straightFrom.joined.push({ item: past, weight: 1 });
    }
    links[to - 1].push([last, b]);
  }
  if (nodes.some((n) => n.was !== void 0)) {
    inOrder(
      columns.map((column) => column.items),
      links
    );
  }
  const into = /* @__PURE__ */ new Map();
  for (const column of columns) {
    column.items.sort((a, b) => a.at - b.at);
    const items = column.items = bundled(column.items, into);
    let at2 = 0;
    items.forEach((item, i) => {
      if (i > 0) at2 += apart(items[i - 1], item);
      item.at = at2;
    });
    const middle = at2 / 2;
    for (const item of items) item.at -= middle;
  }
  for (const item of into.size > 0 ? itemOf.values() : []) {
    for (const other of item.joined) other.item = into.get(other.item) ?? other.item;
  }
  const passes = Math.min(24, 8 + columns.length * 2);
  for (let pass = 0; pass < passes; pass++) {
    const order2 = pass % 2 === 0 ? columns : [...columns].reverse();
    for (const { items } of order2) place2(items);
  }
  const at = /* @__PURE__ */ new Map();
  let main2 = 0;
  columns.forEach((column, i) => {
    main2 += column.long / 2;
    for (const item of column.items) if (item.id) at.set(item.id, { main: main2, cross: item.at });
    const turning = turnsIn[i];
    const label = roomForLabels(turning);
    const plain = Math.max(COLUMN, label ? label + ROUND_LABEL : 0);
    main2 += column.long / 2 + plain + extraFor(turning);
  });
  return at;
}
var SWEEPS = 8;
function inOrder(columns, links) {
  const before = /* @__PURE__ */ new Map();
  const after = /* @__PURE__ */ new Map();
  const add = (to, item, other) => {
    const list = to.get(item);
    if (list) list.push(other);
    else to.set(item, [other]);
  };
  for (const [a, b] of links.flat()) {
    add(after, a, b);
    add(before, b, a);
  }
  const number = () => columns.forEach((items) => items.forEach((item, i) => item.at = i));
  const crossings2 = () => links.reduce((sum, across) => sum + crossingsIn(across), 0);
  let best = null;
  const keep = () => {
    number();
    const now = crossings2();
    if (!best || now < best.crossings) best = { order: columns.map((c) => [...c]), crossings: now };
  };
  const laid = columns.map((items) => [...items].sort((a, b) => a.at - b.at));
  for (const items of columns) items.sort((a, b) => (a.was ?? a.at) - (b.was ?? b.at));
  keep();
  for (let sweep = 0; sweep < SWEEPS; sweep++) {
    const onwards = sweep % 2 === 0;
    const joined2 = onwards ? before : after;
    for (const items of onwards ? columns : [...columns].reverse()) {
      const middle = new Map(
        items.map((item) => {
          const others = joined2.get(item);
          if (!others) return [item, item.at];
          return [item, others.reduce((sum, o) => sum + o.at, 0) / others.length];
        })
      );
      const moving = items.filter((item) => joined2.has(item));
      moving.sort((a, b) => middle.get(a) - middle.get(b) || a.at - b.at);
      let next = 0;
      items.forEach((item, i) => {
        if (joined2.has(item)) items[i] = moving[next++];
      });
      items.forEach((item, i) => item.at = i);
    }
    keep();
  }
  laid.forEach((items, c) => columns[c].splice(0, items.length, ...items));
  keep();
  best.order.forEach((items, c) => columns[c].splice(0, items.length, ...items));
  number();
}
function crossingsIn(links) {
  const sorted = [...links].sort((p, q) => p[0].at - q[0].at || p[1].at - q[1].at);
  const size = Math.max(0, ...links.map(([, b]) => b.at)) + 2;
  const ended = new Int32Array(size + 1);
  let crossings2 = 0;
  sorted.forEach(([, b], i) => {
    let above = 0;
    for (let k = b.at + 1; k > 0; k -= k & -k) above += ended[k];
    crossings2 += i - above;
    for (let k = b.at + 1; k <= size; k += k & -k) ended[k]++;
  });
  return crossings2;
}
function bundled(items, into) {
  if (items.filter((item) => !item.id).length <= MOST_PAST) return items;
  const result = [];
  for (const item of items) {
    const last = result[result.length - 1];
    if (item.id || !last || last.id) {
      result.push(item);
      continue;
    }
    last.size = Math.min(last.size + PASSING2, MOST_LANES * PASSING2);
    last.joined.push(...item.joined);
    into.set(item, last);
  }
  return result;
}
function roomForLabels(turning) {
  const said = turning.filter((t) => t.label.long > 0);
  const longest = Math.max(0, ...said.map((t) => t.label.long));
  const byShape = /* @__PURE__ */ new Map();
  for (const t of said) byShape.set(t.by, [...byShape.get(t.by) ?? [], t]);
  const ends = [];
  for (const [shape2, theirs] of byShape) {
    const other = (t) => (t.a === shape2 ? t.b : t.a).at;
    theirs.sort((p, q) => other(p) - other(q));
    const apart2 = Math.min(PORT, shape2.size * SIDE / Math.max(1, theirs.length - 1));
    theirs.forEach(({ label }, k) => {
      const half = Math.max(1, label.wide / 2 - 3);
      const last = theirs.length - 1;
      const onEdge = last > 0 && half * 2 > apart2;
      const aside = !onEdge ? 0 : k === 0 ? -half : k === last ? half : 0;
      const at = shape2.at + (k - last / 2) * apart2 + aside;
      ends.push([at - half, label.long], [at + half, -label.long]);
    });
  }
  ends.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  let together = 0;
  let most = 0;
  for (const [, change] of ends) most = Math.max(most, together += change);
  return Math.min(Math.max(longest, most), longest * MOST_LABELS);
}
function extraFor(turning) {
  const ends = turning.filter(({ a, b }) => Math.abs(a.at - b.at) > 4).flatMap(({ a, b }) => [
    [Math.min(a.at, b.at), 1],
    [Math.max(a.at, b.at), -1]
  ]).sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  let depth = 0;
  let most = 0;
  for (const [, change] of ends) most = Math.max(most, depth += change);
  return Math.max(0, Math.min(most, 24) - 3) * LANE;
}
function crossAt(points, main2) {
  for (let i = 1; i < points.length; i++) {
    const [p, q] = points[i - 1][0] < points[i][0] ? [points[i - 1], points[i]] : [points[i], points[i - 1]];
    if (main2 < p[0] || main2 > q[0]) continue;
    const t = q[0] === p[0] ? 0 : (main2 - p[0]) / (q[0] - p[0]);
    return p[1] + (q[1] - p[1]) * t;
  }
  return null;
}
var apart = (a, b) => (a.size + b.size) / 2 + (a.id && b.id ? BESIDE : a.id || b.id ? PAST : PASSING2);
function place2(items) {
  const blocks = [];
  const offsets = [];
  let offset = 0;
  items.forEach((item, i2) => {
    if (i2 > 0) offset += apart(items[i2 - 1], item);
    offsets.push(offset);
    let [sum, weight] = [item.at * 0.05, 0.05];
    for (const { item: other, weight: w } of item.joined) {
      sum += other.at * w;
      weight += w;
    }
    let block = { sum: sum - offset * weight, weight, count: 1 };
    while (blocks.length > 0) {
      const before = blocks[blocks.length - 1];
      if (before.sum / before.weight <= block.sum / block.weight) break;
      blocks.pop();
      block = {
        sum: before.sum + block.sum,
        weight: before.weight + block.weight,
        count: before.count + block.count
      };
    }
    blocks.push(block);
  });
  let i = 0;
  for (const { sum, weight, count } of blocks) {
    for (let k = 0; k < count; k++, i++) items[i].at = sum / weight + offsets[i];
  }
}

// ../export/src/layers.ts
var SCREEN = { width: 1400, height: 850 };
var READABLE = 0.4;
var EASY = 0.5;
var MUCH2 = 1.3;
var BESIDE2 = 50;
var PASSING3 = 14;
var seenAt = (long, wide, across) => across ? Math.min(SCREEN.width / long, SCREEN.height / wide) : Math.min(SCREEN.width / wide, SCREEN.height / long);
function layOutLayers(dagre2, graph, direction) {
  dagre2.layout(graph);
  const across = direction === "LR" || direction === "RL";
  const nodes = graph.nodes().map((id) => ({ ...graph.node(id), id }));
  const edges = graph.edges().map((e) => ({ from: e.v, to: e.w, e }));
  let changed = false;
  for (const group of groupsOf(nodes, edges)) {
    const layers = spreadLayers(group.nodes, group.edges, across);
    if (!layers) continue;
    changed = true;
    for (const n of group.nodes) graph.node(n.id).was = across ? n.y : n.x;
    for (const { from, to, e } of group.edges) {
      const minlen = Math.abs(layers.get(to) - layers.get(from));
      graph.edge(e).minlen = minlen;
    }
  }
  if (changed) dagre2.layout(graph);
}
function spreadLayers(nodes, edges, across) {
  if (nodes.length < 8) return null;
  const mainOf = (n) => across ? n.x : n.y;
  const sorted = [...nodes].sort((a, b) => mainOf(a) - mainOf(b));
  const shapes = [];
  const middles = [];
  for (const n of sorted) {
    if (middles.length === 0 || mainOf(n) - middles[middles.length - 1] > 1)
      middles.push(mainOf(n));
    shapes.push({
      id: n.id,
      long: across ? n.width : n.height,
      wide: across ? n.height : n.width,
      layer: middles.length - 1,
      cross: across ? n.y : n.x
    });
  }
  if (middles.length < 2) return null;
  const byId = new Map(shapes.map((s) => [s.id, s]));
  const before = new Map(shapes.map((s) => [s.id, []]));
  const after = new Map(shapes.map((s) => [s.id, []]));
  for (const { from, to } of edges) {
    const [a, b] = [byId.get(from), byId.get(to)];
    if (a.layer === b.layer) return null;
    const [first, second] = a.layer < b.layer ? [a, b] : [b, a];
    before.get(second.id).push(first);
    after.get(first.id).push(second);
  }
  const depth = /* @__PURE__ */ new Map();
  for (const s of [...shapes].reverse()) {
    depth.set(s.id, Math.max(0, ...after.get(s.id).map((n) => depth.get(n.id) + 1)));
  }
  const longOf = (list) => Math.max(0, ...list.map((s) => s.long));
  const now = layersOf(shapes, (s) => s.layer);
  const gap = Math.max(
    80,
    now.slice(1).reduce((sum, layer, i) => {
      const half = (longOf(layer) + longOf(now[i])) / 2;
      return sum + middles[i + 1] - middles[i] - half;
    }, 0) / (now.length - 1)
  );
  const sizeOf = (layers, at) => {
    const long = layers.reduce((sum, layer) => sum + longOf(layer) + gap, -gap);
    const past = layers.map(() => 0);
    for (const [id, nexts] of after) {
      for (const next of nexts) for (let l = at(byId.get(id)) + 1; l < at(next); l++) past[l] += 1;
    }
    const wide = layers.map(
      (layer, l) => layer.reduce((sum, s) => sum + s.wide + BESIDE2, -BESIDE2) + past[l] * PASSING3
    );
    return seenAt(long, Math.max(...wide), across);
  };
  const asIs = sizeOf(now, (s) => s.layer);
  if (asIs >= READABLE) return null;
  const within = (most) => {
    const placed2 = /* @__PURE__ */ new Map();
    let left = [...shapes].sort((a, b) => depth.get(b.id) - depth.get(a.id) || a.cross - b.cross);
    for (let layer = 0; left.length > 0; layer++) {
      const isReady = (s) => s.layer <= layer && before.get(s.id).every((b) => (placed2.get(b.id) ?? layer) < layer);
      const ready = left.filter(isReady);
      const here = /* @__PURE__ */ new Set();
      let room = most + BESIDE2;
      for (let i = 0, next = 0; i < ready.length && room > 0; i = next) {
        while (next < ready.length && depth.get(ready[next].id) === depth.get(ready[i].id)) next++;
        const alike = ready.slice(i, next);
        const all = alike.reduce((sum, s) => sum + s.wide + BESIDE2, 0);
        const share = Math.min(1, room / all);
        let owed = share < 1 ? 0.5 : 1;
        for (const s of alike) {
          owed += share;
          if (owed < 1 || here.size > 0 && s.wide + BESIDE2 > room) continue;
          owed -= 1;
          here.add(s);
          room -= s.wide + BESIDE2;
        }
      }
      if (here.size === 0 && ready.length > 0) here.add(ready[0]);
      for (const s of here) placed2.set(s.id, layer);
      left = left.filter((s) => !here.has(s));
    }
    return placed2;
  };
  const widest = Math.max(...now.map((l) => l.reduce((sum, s) => sum + s.wide + BESIDE2, -BESIDE2)));
  let best = null;
  for (let most = widest * 0.8; most > widest / 40 && !(best && best.seen >= EASY); most *= 0.8) {
    const at = within(most);
    const layerOf = (s) => at.get(s.id);
    const seen = sizeOf(layersOf(shapes, layerOf), layerOf);
    if (!best || seen > best.seen) best = { at, seen };
  }
  return best && best.seen >= asIs * MUCH2 ? best.at : null;
}
function layersOf(shapes, at) {
  const layers = [];
  for (const s of shapes) (layers[at(s)] ??= []).push(s);
  return Array.from(layers, (l) => l ?? []);
}

// ../export/src/channels.ts
var CLEAR = 10;
var LANE2 = 26;
var NEAR = 12;
function roomToTurn({ left, right }, boxes) {
  let from = left.x + CLEAR;
  let to = right.x - CLEAR;
  const [top, bottom] = [Math.min(left.y, right.y), Math.max(left.y, right.y)];
  const across = [];
  for (const b of boxes) {
    const [x0, x1] = [b.x - CLEAR, b.x + b.width + CLEAR];
    if (x1 <= left.x || x0 >= right.x) continue;
    const beside = (y) => y > b.y - CLEAR && y < b.y + b.height + CLEAR;
    if (beside(left.y)) to = Math.min(to, x0);
    if (beside(right.y)) from = Math.max(from, x1);
    if (bottom > b.y - CLEAR && top < b.y + b.height + CLEAR) across.push([x0, x1]);
  }
  if (from >= to) return [];
  across.sort((a, b) => a[0] - b[0]);
  const room = [];
  let at = from;
  for (const [x0, x1] of across) {
    if (x0 > at) room.push([at, Math.min(x0, to)]);
    at = Math.max(at, x1);
    if (at >= to) break;
  }
  if (at < to) room.push([at, to]);
  return room.filter(([a, b]) => b - a >= 1);
}
function wayAcross(run2, boxes) {
  const level = Math.abs(run2.left.y - run2.right.y) < 1;
  const to = level ? { ...run2.right, y: run2.left.y + 1 } : run2.right;
  return roomToTurn({ left: run2.left, right: to }, boxes)[0] ?? null;
}
var TRACK3 = 14;
var TIGHT = 7;
var FARTHEST = 150;
var ON_ANOTHER = 600;
var CLOSE_TO = 40;
var JOG = 200;
var OFF_LEVEL = 0.02;
function crowding(y, from, to, levels) {
  let cost = 0;
  for (const l of levels) {
    const off = Math.abs(l.y - y);
    if (off >= TRACK3 - 1 || Math.min(l.to, to) - Math.max(l.from, from) <= CLEAR) continue;
    cost += off < TIGHT - 1 ? ON_ANOTHER : CLOSE_TO;
  }
  return cost;
}
function passFor(run2, boxes, levels, before) {
  const { left, right } = run2;
  const [low, high] = [Math.min(left.y, right.y) - FARTHEST, Math.max(left.y, right.y) + FARTHEST];
  const near = boxes.filter(
    (b) => b.x - CLEAR < right.x && b.x + b.width + CLEAR > left.x && b.y - CLEAR < high && b.y + b.height + CLEAR > low
  );
  const was = before?.heights.length === 1 ? before.heights[0] : void 0;
  const heights = new Set(was === void 0 ? [] : [was]);
  for (const b of near) {
    for (let k = 0; k < 10; k++) {
      heights.add(b.y - CLEAR - 1 - k * TIGHT);
      heights.add(b.y + b.height + CLEAR + 1 + k * TIGHT);
    }
  }
  const level = run2.by && run2[run2.by].y;
  const away = (y) => Math.abs(left.y - y) + Math.abs(right.y - y) + (level === void 0 ? 0 : Math.abs(level - y) * OFF_LEVEL);
  let best = null;
  for (const y of [...heights].sort((a, b) => away(a) - away(b) || a - b)) {
    if (y < low || y > high) continue;
    const least = away(y) - (y === was ? TRACK3 : 0);
    if (best && least >= best.cost) continue;
    const [off] = roomToTurn({ left, right: { x: right.x, y } }, near);
    const back = roomToTurn({ left: { x: left.x, y }, right }, near).pop();
    if (!off || !back || back[0] <= off[1]) continue;
    const cost = least + crowding(y, off[0], back[1], levels);
    if (!best || cost < best.cost) best = { pass: { heights: [y], rooms: [off, back] }, cost };
  }
  return best?.pass ?? null;
}
function passThrough(run2, boxes, levels, before) {
  const { left, right } = run2;
  let [start, end] = [left.x + CLEAR, right.x - CLEAR];
  const columns = [];
  for (const b of [...boxes].sort((p, q) => p.x - q.x)) {
    const [x0, x1] = [b.x - CLEAR, b.x + b.width + CLEAR];
    if (x1 <= left.x || x0 >= right.x) continue;
    const beside = (y) => y > b.y - CLEAR && y < b.y + b.height + CLEAR;
    if (x0 <= left.x || x1 >= right.x) {
      if (beside(x0 <= left.x ? left.y : right.y)) return null;
      if (x0 <= left.x) start = Math.max(start, x1);
      else end = Math.min(end, x0);
      continue;
    }
    const last = columns[columns.length - 1];
    if (last && x0 < last.to + 1) {
      last.to = Math.max(last.to, x1);
      last.boxes.push(b);
    } else columns.push({ from: x0, to: x1, boxes: [b] });
  }
  if (columns.length === 0) return null;
  const rooms = [...columns, null].map((column, c) => [
    c === 0 ? start : columns[c - 1].to,
    column ? column.from : end
  ]);
  if (rooms.some(([a, b]) => b - a < 1)) return null;
  const every = /* @__PURE__ */ new Set([left.y, right.y, ...before?.heights ?? []]);
  for (const { boxes: inIt } of columns) {
    for (const b of inIt) {
      for (let k = 0; k < 5; k++) {
        every.add(b.y - CLEAR - 1 - k * TIGHT);
        every.add(b.y + b.height + CLEAR + 1 + k * TIGHT);
      }
    }
  }
  const heights = Float64Array.from(every).sort();
  const kept = new Set(before?.heights);
  const level = run2.by && run2[run2.by].y;
  const between = (low, high, each) => {
    let i = 0;
    for (let step = heights.length; step > 0; step >>= 1) {
      while (i + step <= heights.length && heights[i + step - 1] <= low) i += step;
    }
    for (; i < heights.length && heights[i] < high; i++) each(i);
  };
  let cost = heights.map((y) => Math.abs(y - left.y) + (y === left.y ? 0 : JOG));
  const from = [];
  columns.forEach((column, c) => {
    const cameFrom = Int32Array.from(heights, (_, i) => i);
    if (c > 0) {
      const next = cost.slice();
      for (const way of [1, -1]) {
        let best = -1;
        for (let i = way > 0 ? 0 : heights.length - 1; i >= 0 && i < heights.length; i += way) {
          const over = best < 0 ? Infinity : cost[best] + Math.abs(heights[i] - heights[best]);
          if (over + JOG < next[i]) [next[i], cameFrom[i]] = [over + JOG, best];
          if (cost[i] <= over) best = i;
        }
      }
      cost = next;
    }
    from.push(cameFrom);
    for (const b of column.boxes) {
      between(b.y - CLEAR, b.y + b.height + CLEAR, (i) => cost[i] = Infinity);
    }
    const [x0, x1] = [rooms[c][0], rooms[c + 1][1]];
    for (const l of levels) {
      if (Math.min(l.to, x1) - Math.max(l.from, x0) <= CLEAR) continue;
      between(l.y - TRACK3 + 1, l.y + TRACK3 - 1, (i) => {
        cost[i] += Math.abs(heights[i] - l.y) < TIGHT - 1 ? ON_ANOTHER : CLOSE_TO;
      });
    }
    heights.forEach((y, i) => {
      if (level !== void 0) cost[i] += Math.abs(y - level) * OFF_LEVEL;
      if (kept.has(y)) cost[i] -= TRACK3;
    });
  });
  let at = -1;
  let least = Infinity;
  heights.forEach((y, i) => {
    const all = cost[i] + Math.abs(y - right.y) + (y === right.y ? 0 : JOG);
    if (all < least) [at, least] = [i, all];
  });
  if (at < 0) return null;
  const through = [];
  for (let c = columns.length - 1; c >= 0; c--) {
    through[c] = heights[at];
    at = from[c][at];
  }
  const pass = { heights: [], rooms: [] };
  [...through, right.y].forEach((y, c) => {
    if (y === (c === 0 ? left.y : through[c - 1])) return;
    pass.rooms.push(rooms[c]);
    pass.heights.push(y);
  });
  pass.heights.pop();
  return pass.heights.length > 0 ? pass : null;
}
function passAlong(route, boxes, levels) {
  if (route.length < 6 || route.length % 2 !== 0) return null;
  for (let k = 0; k < route.length - 1; k += 2) {
    if (Math.abs(route[k][1] - route[k + 1][1]) > 0.5 || route[k + 1][0] <= route[k][0])
      return null;
  }
  const stretches = route.length / 2;
  const heights = [];
  const last = { x: route[route.length - 1][0], y: route[route.length - 1][1] };
  const roomAt = (k, y2, next) => {
    const x = route[k * 2 + 1][0];
    const run2 = {
      left: { x: route[k * 2][0], y: y2 },
      right: { x: route[k * 2 + 3][0], y: next }
    };
    return roomToTurn(run2, boxes).find(([a, b]) => x > a - 2 && x < b + 2) ?? null;
  };
  let y = route[0][1];
  const rooms = [];
  for (let k = 1; k < stretches; k++) {
    const wanted = k === stretches - 1 ? last.y : route[k * 2][1];
    let best = null;
    for (const off of k === stretches - 1 ? [0] : [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5]) {
      const height = wanted + off * TIGHT;
      const room = roomAt(k - 1, y, height);
      if (!room || k < stretches - 1 && !roomAt(k, height, route[(k + 1) * 2][1])) continue;
      const [from, to] = [route[k * 2][0], route[k * 2 + 1][0]];
      const cost = Math.abs(off) + (k === stretches - 1 ? 0 : crowding(height, from, to, levels));
      if (!best || cost < best.cost) best = { height, room, cost };
    }
    if (!best) return null;
    rooms.push(best.room);
    y = best.height;
    if (k < stretches - 1) heights.push(best.height);
  }
  return { heights, rooms };
}
var spanOf = ({ left, right }) => left.y < right.y ? [left.y, right.y] : [right.y, left.y];
var meet = (a, b) => {
  const [p, q] = [spanOf(a), spanOf(b)];
  return p[0] < q[1] + NEAR && q[0] < p[1] + NEAR;
};
function crossings(a, b) {
  const within = (y, [low, high]) => y > low - 1 && y < high + 1;
  return (within(a.right.y, spanOf(b)) ? 1 : 0) + (within(b.left.y, spanOf(a)) ? 1 : 0);
}
function lanesFor(runs, boxesOf) {
  const turns = runs.map(() => null);
  const taken = [];
  runs.forEach((run2, index) => {
    if (Math.abs(run2.left.y - run2.right.y) < 1) return;
    const rooms = roomToTurn(run2, boxesOf(index));
    if (rooms.length === 0) return;
    const busy = (room2) => taken.filter((t) => overlap(t.room, room2) > 0 && meet(runs[t.index], run2)).length;
    const [room] = rooms.map((r) => ({ r, busy: busy(r) })).sort((a, b) => a.busy - b.busy || b.r[1] - b.r[0] - (a.r[1] - a.r[0])).map(({ r }) => r);
    taken.push({ index, room });
  });
  const gaps = [];
  for (const { index, room } of taken) {
    const gap = gaps.find((g) => overlap(g.room, room) >= Math.min(LANE2 * 2, width(room) * 0.6));
    if (gap) {
      gap.room = [Math.max(gap.room[0], room[0]), Math.min(gap.room[1], room[1])];
      gap.members.push(index);
    } else gaps.push({ room: [...room], members: [index] });
  }
  for (const { room, members } of gaps) {
    const order2 = inOrder2(members, runs);
    const before = /* @__PURE__ */ new Map();
    const after = /* @__PURE__ */ new Map();
    order2.forEach((m, k) => {
      const others = order2.slice(0, k).filter((o) => meet(runs[o], runs[m]));
      before.set(m, Math.max(0, ...others.map((o) => before.get(o) + 1)));
    });
    for (let k = order2.length - 1; k >= 0; k--) {
      const others = order2.slice(k + 1).filter((o) => meet(runs[o], runs[order2[k]]));
      after.set(order2[k], Math.max(0, ...others.map((o) => after.get(o) + 1)));
    }
    const lanes = Math.max(...order2.map((m) => before.get(m) + after.get(m) + 1));
    const apart2 = Math.min(LANE2, width(room) / (lanes + 1));
    const needed = (side) => Math.max(0, ...members.map((m) => runs[m].label?.on === side ? runs[m].label.needs : 0));
    const [from, to] = [room[0] + needed("left"), room[1] - needed("right")];
    const half = Math.min(width(room) / 2, (lanes + 1) * apart2 / 2);
    const middle = Math.min(room[1] - half, Math.max(room[0] + half, (from + to) / 2));
    for (const m of order2) {
      turns[m] = middle + (before.get(m) - after.get(m)) / 2 * apart2;
    }
    separate(order2, runs, turns, Math.min(8, apart2), room);
  }
  return turns;
}
var width = ([a, b]) => b - a;
var overlap = (a, b) => Math.min(a[1], b[1]) - Math.max(a[0], b[0]);
function inOrder2(members, runs) {
  const start = [...members].sort(
    (a, b) => runs[a].left.y - runs[b].left.y || runs[a].right.y - runs[b].right.y
  );
  const n = start.length;
  const worse = start.map(
    (a) => start.map((b) => a === b ? 0 : crossings(runs[a], runs[b]) - crossings(runs[b], runs[a]))
  );
  const order2 = [];
  const left = new Set(start.keys());
  const costs = worse.map((row) => row.reduce((sum, w) => sum + Math.max(0, w), 0));
  const saves = worse.map((row) => row.reduce((sum, w) => sum + Math.max(0, -w), 0));
  while (left.size > 0) {
    let next = -1;
    for (const p of left) {
      if (costs[p] === 0) {
        next = p;
        break;
      }
      if (next < 0 || saves[p] - costs[p] > saves[next] - costs[next]) next = p;
    }
    order2.push(next);
    left.delete(next);
    for (const p of left) {
      costs[p] -= Math.max(0, worse[p][next]);
      saves[p] -= Math.max(0, -worse[p][next]);
    }
  }
  for (let pass = 0; pass < 4; pass++) {
    let changed = false;
    for (let p = 0; p < n; p++) {
      const at = order2.indexOf(p);
      let [cost, best, to] = [0, 0, at];
      for (let k = at - 1; k >= 0; k--) {
        cost += worse[p][order2[k]];
        if (cost < best) [best, to] = [cost, k];
      }
      cost = 0;
      for (let k = at + 1; k < n; k++) {
        cost -= worse[p][order2[k]];
        if (cost < best) [best, to] = [cost, k];
      }
      if (to === at) continue;
      order2.splice(at, 1);
      order2.splice(to, 0, p);
      changed = true;
    }
    if (!changed) break;
  }
  return order2.map((p) => start[p]);
}
function separate(order2, runs, turns, apart2, [from, to]) {
  order2.forEach((m, k) => {
    for (const o of order2.slice(0, k)) {
      if (meet(runs[o], runs[m]) && turns[m] < turns[o] + apart2) turns[m] = turns[o] + apart2;
    }
    turns[m] = Math.min(to, Math.max(from, turns[m]));
  });
}

// ../export/src/iconData.ts
var ICONS = {
  server: {
    label: "Server",
    paths: [
      "M4 2H20A2 2 0 0 1 22 4V8A2 2 0 0 1 20 10H4A2 2 0 0 1 2 8V4A2 2 0 0 1 4 2Z",
      "M4 14H20A2 2 0 0 1 22 16V20A2 2 0 0 1 20 22H4A2 2 0 0 1 2 20V16A2 2 0 0 1 4 14Z",
      "M6 6L6.01 6",
      "M6 18L6.01 18"
    ]
  },
  database: {
    label: "Database",
    paths: [
      "M3 5A9 3 0 1 0 21 5A9 3 0 1 0 3 5Z",
      "M3 5V19A9 3 0 0 0 21 19V5",
      "M3 12A9 3 0 0 0 21 12"
    ]
  },
  cloud: { label: "Cloud", paths: ["M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z"] },
  "hard-drive": {
    label: "Storage",
    paths: [
      "M22 12L2 12",
      "M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z",
      "M6 16L6.01 16",
      "M10 16L10.01 16"
    ]
  },
  container: {
    label: "Container",
    paths: [
      "M22 7.7c0-.6-.4-1.2-.8-1.5l-6.3-3.9a1.72 1.72 0 0 0-1.7 0l-10.3 6c-.5.2-.9.8-.9 1.4v6.6c0 .5.4 1.2.8 1.5l6.3 3.9a1.72 1.72 0 0 0 1.7 0l10.3-6c.5-.3.9-1 .9-1.5Z",
      "M10 21.9V14L2.1 9.1",
      "m10 14 11.9-6.9",
      "M14 19.8v-8.1",
      "M18 17.5V9.4"
    ]
  },
  cpu: {
    label: "Compute",
    paths: [
      "M6 4H18A2 2 0 0 1 20 6V18A2 2 0 0 1 18 20H6A2 2 0 0 1 4 18V6A2 2 0 0 1 6 4Z",
      "M10 9H14A1 1 0 0 1 15 10V14A1 1 0 0 1 14 15H10A1 1 0 0 1 9 14V10A1 1 0 0 1 10 9Z",
      "M15 2v2",
      "M15 20v2",
      "M2 15h2",
      "M2 9h2",
      "M20 15h2",
      "M20 9h2",
      "M9 2v2",
      "M9 20v2"
    ]
  },
  globe: {
    label: "Web",
    paths: [
      "M2 12A10 10 0 1 0 22 12A10 10 0 1 0 2 12Z",
      "M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20",
      "M2 12h20"
    ]
  },
  shield: {
    label: "Security",
    paths: [
      "M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"
    ]
  },
  lock: {
    label: "Lock",
    paths: [
      "M5 11H19A2 2 0 0 1 21 13V20A2 2 0 0 1 19 22H5A2 2 0 0 1 3 20V13A2 2 0 0 1 5 11Z",
      "M7 11V7a5 5 0 0 1 10 0v4"
    ]
  },
  user: {
    label: "User",
    paths: ["M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2", "M8 7A4 4 0 1 0 16 7A4 4 0 1 0 8 7Z"]
  },
  users: {
    label: "Users",
    paths: [
      "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2",
      "M5 7A4 4 0 1 0 13 7A4 4 0 1 0 5 7Z",
      "M22 21v-2a4 4 0 0 0-3-3.87",
      "M16 3.13a4 4 0 0 1 0 7.75"
    ]
  },
  smartphone: {
    label: "Mobile",
    paths: [
      "M7 2H17A2 2 0 0 1 19 4V20A2 2 0 0 1 17 22H7A2 2 0 0 1 5 20V4A2 2 0 0 1 7 2Z",
      "M12 18h.01"
    ]
  },
  monitor: {
    label: "Desktop",
    paths: [
      "M4 3H20A2 2 0 0 1 22 5V15A2 2 0 0 1 20 17H4A2 2 0 0 1 2 15V5A2 2 0 0 1 4 3Z",
      "M8 21L16 21",
      "M12 17L12 21"
    ]
  },
  laptop: {
    label: "Laptop",
    paths: [
      "M20 16V7a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v9m16 0H4m16 0 1.28 2.55a1 1 0 0 1-.9 1.45H3.62a1 1 0 0 1-.9-1.45L4 16"
    ]
  },
  "app-window": {
    label: "Web app",
    paths: [
      "M4 4H20A2 2 0 0 1 22 6V18A2 2 0 0 1 20 20H4A2 2 0 0 1 2 18V6A2 2 0 0 1 4 4Z",
      "M10 4v4",
      "M2 8h20",
      "M6 4v4"
    ]
  },
  mail: {
    label: "Email",
    paths: [
      "M4 4H20A2 2 0 0 1 22 6V18A2 2 0 0 1 20 20H4A2 2 0 0 1 2 18V6A2 2 0 0 1 4 4Z",
      "m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"
    ]
  },
  "message-square": {
    label: "Chat",
    paths: ["M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"]
  },
  zap: {
    label: "Function",
    paths: [
      "M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z"
    ]
  },
  layers: {
    label: "Layers",
    paths: [
      "m12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z",
      "m22 17.65-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65",
      "m22 12.65-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65"
    ]
  },
  "git-branch": {
    label: "Branch",
    paths: [
      "M6 3L6 15",
      "M15 6A3 3 0 1 0 21 6A3 3 0 1 0 15 6Z",
      "M3 18A3 3 0 1 0 9 18A3 3 0 1 0 3 18Z",
      "M18 9a9 9 0 0 1-9 9"
    ]
  },
  box: {
    label: "Component",
    paths: [
      "M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z",
      "m3.3 7 8.7 5 8.7-5",
      "M12 22V12"
    ]
  },
  package: {
    label: "Package",
    paths: [
      "M11 21.73a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73z",
      "M12 22V12",
      "m3.3 7 7.703 4.734a2 2 0 0 0 1.994 0L20.7 7",
      "m7.5 4.27 9 5.15"
    ]
  },
  boxes: {
    label: "Packages",
    paths: [
      "M2.97 12.92A2 2 0 0 0 2 14.63v3.24a2 2 0 0 0 .97 1.71l3 1.8a2 2 0 0 0 2.06 0L12 19v-5.5l-5-3-4.03 2.42Z",
      "m7 16.5-4.74-2.85",
      "m7 16.5 5-3",
      "M7 16.5v5.17",
      "M12 13.5V19l3.97 2.38a2 2 0 0 0 2.06 0l3-1.8a2 2 0 0 0 .97-1.71v-3.24a2 2 0 0 0-.97-1.71L17 10.5l-5 3Z",
      "m17 16.5-5-3",
      "m17 16.5 4.74-2.85",
      "M17 16.5v5.17",
      "M7.97 4.42A2 2 0 0 0 7 6.13v4.37l5 3 5-3V6.13a2 2 0 0 0-.97-1.71l-3-1.8a2 2 0 0 0-2.06 0l-3 1.8Z",
      "M12 8 7.26 5.15",
      "m12 8 4.74-2.85",
      "M12 13.5V8"
    ]
  },
  network: {
    label: "Network",
    paths: [
      "M17 16H21A1 1 0 0 1 22 17V21A1 1 0 0 1 21 22H17A1 1 0 0 1 16 21V17A1 1 0 0 1 17 16Z",
      "M3 16H7A1 1 0 0 1 8 17V21A1 1 0 0 1 7 22H3A1 1 0 0 1 2 21V17A1 1 0 0 1 3 16Z",
      "M10 2H14A1 1 0 0 1 15 3V7A1 1 0 0 1 14 8H10A1 1 0 0 1 9 7V3A1 1 0 0 1 10 2Z",
      "M5 16v-3a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v3",
      "M12 12V8"
    ]
  },
  router: {
    label: "Router",
    paths: [
      "M4 14H20A2 2 0 0 1 22 16V20A2 2 0 0 1 20 22H4A2 2 0 0 1 2 20V16A2 2 0 0 1 4 14Z",
      "M6.01 18H6",
      "M10.01 18H10",
      "M15 10v4",
      "M17.84 7.17a4 4 0 0 0-5.66 0",
      "M20.66 4.34a8 8 0 0 0-11.31 0"
    ]
  },
  radio: {
    label: "Pub/sub",
    paths: [
      "M4.9 19.1C1 15.2 1 8.8 4.9 4.9",
      "M7.8 16.2c-2.3-2.3-2.3-6.1 0-8.5",
      "M10 12A2 2 0 1 0 14 12A2 2 0 1 0 10 12Z",
      "M16.2 7.8c2.3 2.3 2.3 6.1 0 8.5",
      "M19.1 4.9C23 8.8 23 15.1 19.1 19"
    ]
  },
  activity: {
    label: "Monitoring",
    paths: [
      "M22 12h-2.48a2 2 0 0 0-1.93 1.46l-2.35 8.36a.25.25 0 0 1-.48 0L9.24 2.18a.25.25 0 0 0-.48 0l-2.35 8.36A2 2 0 0 1 4.49 12H2"
    ]
  },
  search: { label: "Search", paths: ["M3 11A8 8 0 1 0 19 11A8 8 0 1 0 3 11Z", "m21 21-4.3-4.3"] },
  key: {
    label: "Secrets",
    paths: [
      "m15.5 7.5 2.3 2.3a1 1 0 0 0 1.4 0l2.1-2.1a1 1 0 0 0 0-1.4L19 4",
      "m21 2-9.6 9.6",
      "M2 15.5A5.5 5.5 0 1 0 13 15.5A5.5 5.5 0 1 0 2 15.5Z"
    ]
  },
  file: {
    label: "File",
    paths: [
      "M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z",
      "M14 2v4a2 2 0 0 0 2 2h4"
    ]
  },
  folder: {
    label: "Folder",
    paths: [
      "M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"
    ]
  },
  archive: {
    label: "Bucket",
    paths: [
      "M3 3H21A1 1 0 0 1 22 4V7A1 1 0 0 1 21 8H3A1 1 0 0 1 2 7V4A1 1 0 0 1 3 3Z",
      "M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8",
      "M10 12h4"
    ]
  },
  "credit-card": {
    label: "Payments",
    paths: [
      "M4 5H20A2 2 0 0 1 22 7V17A2 2 0 0 1 20 19H4A2 2 0 0 1 2 17V7A2 2 0 0 1 4 5Z",
      "M2 10L22 10"
    ]
  },
  "chart-column": {
    label: "Analytics",
    paths: ["M3 3v16a2 2 0 0 0 2 2h16", "M18 17V9", "M13 17V5", "M8 17v-3"]
  },
  workflow: {
    label: "Workflow",
    paths: [
      "M5 3H9A2 2 0 0 1 11 5V9A2 2 0 0 1 9 11H5A2 2 0 0 1 3 9V5A2 2 0 0 1 5 3Z",
      "M7 11v4a2 2 0 0 0 2 2h4",
      "M15 13H19A2 2 0 0 1 21 15V19A2 2 0 0 1 19 21H15A2 2 0 0 1 13 19V15A2 2 0 0 1 15 13Z"
    ]
  },
  cog: {
    label: "Worker",
    paths: [
      "M12 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16Z",
      "M12 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z",
      "M12 2v2",
      "M12 22v-2",
      "m17 20.66-1-1.73",
      "M11 10.27 7 3.34",
      "m20.66 17-1.73-1",
      "m3.34 7 1.73 1",
      "M14 12h8",
      "M2 12h2",
      "m20.66 7-1.73 1",
      "m3.34 17 1.73-1",
      "m17 3.34-1 1.73",
      "m11 13.73-4 6.93"
    ]
  },
  bell: {
    label: "Notifications",
    paths: ["M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9", "M10.3 21a1.94 1.94 0 0 0 3.4 0"]
  },
  scale: {
    label: "Balancer",
    paths: [
      "m16 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z",
      "m2 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z",
      "M7 21h10",
      "M12 3v18",
      "M3 7h2c2 0 5-1 7-2 2 1 5 2 7 2h2"
    ]
  },
  "share-2": {
    label: "Fan-out",
    paths: [
      "M15 5A3 3 0 1 0 21 5A3 3 0 1 0 15 5Z",
      "M3 12A3 3 0 1 0 9 12A3 3 0 1 0 3 12Z",
      "M15 19A3 3 0 1 0 21 19A3 3 0 1 0 15 19Z",
      "M8.59 13.51L15.42 17.49",
      "M15.41 6.51L8.59 10.49"
    ]
  },
  "list-ordered": {
    label: "Queue",
    paths: [
      "M10 12h11",
      "M10 18h11",
      "M10 6h11",
      "M4 10h2",
      "M4 6h1v4",
      "M6 18H4c0-1 2-2 2-3s-1-1.5-2-1"
    ]
  },
  "memory-stick": {
    label: "Cache",
    paths: [
      "M6 19v-3",
      "M10 19v-3",
      "M14 19v-3",
      "M18 19v-3",
      "M8 11V9",
      "M16 11V9",
      "M12 11V9",
      "M2 15h20",
      "M2 7a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v1.1a2 2 0 0 0 0 3.837V17a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-5.1a2 2 0 0 0 0-3.837Z"
    ]
  },
  timer: {
    label: "Scheduler",
    paths: ["M10 2L14 2", "M12 14L15 11", "M4 14A8 8 0 1 0 20 14A8 8 0 1 0 4 14Z"]
  },
  gauge: { label: "Metrics", paths: ["m12 14 4-4", "M3.34 19a10 10 0 1 1 17.32 0"] },
  fingerprint: {
    label: "Identity",
    paths: [
      "M12 10a2 2 0 0 0-2 2c0 1.02-.1 2.51-.26 4",
      "M14 13.12c0 2.38 0 6.38-1 8.88",
      "M17.29 21.02c.12-.6.43-2.3.5-3.02",
      "M2 12a10 10 0 0 1 18-6",
      "M2 16h.01",
      "M21.8 16c.2-2 .131-5.354 0-6",
      "M5 19.5C5.5 18 6 15 6 12a6 6 0 0 1 .34-2",
      "M8.65 22c.21-.66.45-1.32.57-2",
      "M9 6.8a6 6 0 0 1 9 5.2v2"
    ]
  },
  webhook: {
    label: "Webhook",
    paths: [
      "M18 16.98h-5.99c-1.1 0-1.95.94-2.48 1.9A4 4 0 0 1 2 17c.01-.7.2-1.4.57-2",
      "m6 17 3.13-5.78c.53-.97.1-2.18-.5-3.1a4 4 0 1 1 6.89-4.06",
      "m12 6 3.13 5.73C15.66 12.7 16.9 13 18 13a4 4 0 0 1 0 8"
    ]
  },
  "brain-circuit": {
    label: "Machine learning",
    paths: [
      "M12 5a3 3 0 1 0-5.997.125 4 4 0 0 0-2.526 5.77 4 4 0 0 0 .556 6.588A4 4 0 1 0 12 18Z",
      "M9 13a4.5 4.5 0 0 0 3-4",
      "M6.003 5.125A3 3 0 0 0 6.401 6.5",
      "M3.477 10.896a4 4 0 0 1 .585-.396",
      "M6 18a4 4 0 0 1-1.967-.516",
      "M12 13h4",
      "M12 18h6a2 2 0 0 1 2 2v1",
      "M12 8h8",
      "M16 8V5a2 2 0 0 1 2-2",
      "M15.5 13A0.5 0.5 0 1 0 16.5 13A0.5 0.5 0 1 0 15.5 13Z",
      "M17.5 3A0.5 0.5 0 1 0 18.5 3A0.5 0.5 0 1 0 17.5 3Z",
      "M19.5 21A0.5 0.5 0 1 0 20.5 21A0.5 0.5 0 1 0 19.5 21Z",
      "M19.5 8A0.5 0.5 0 1 0 20.5 8A0.5 0.5 0 1 0 19.5 8Z"
    ]
  },
  bot: {
    label: "AI agent",
    paths: [
      "M12 8V4H8",
      "M6 8H18A2 2 0 0 1 20 10V18A2 2 0 0 1 18 20H6A2 2 0 0 1 4 18V10A2 2 0 0 1 6 8Z",
      "M2 14h2",
      "M20 14h2",
      "M15 13v2",
      "M9 13v2"
    ]
  },
  "shopping-cart": {
    label: "Shop",
    paths: [
      "M7 21A1 1 0 1 0 9 21A1 1 0 1 0 7 21Z",
      "M18 21A1 1 0 1 0 20 21A1 1 0 1 0 18 21Z",
      "M2.05 2.05h2l2.66 12.42a2 2 0 0 0 2 1.58h9.78a2 2 0 0 0 1.95-1.57l1.65-7.43H5.12"
    ]
  },
  warehouse: {
    label: "Warehouse",
    paths: [
      "M22 8.35V20a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8.35A2 2 0 0 1 3.26 6.5l8-3.2a2 2 0 0 1 1.48 0l8 3.2A2 2 0 0 1 22 8.35Z",
      "M6 18h12",
      "M6 14h12",
      "M6 10H18V22H6Z"
    ]
  },
  "radio-tower": {
    label: "Broadcast",
    paths: [
      "M4.9 16.1C1 12.2 1 5.8 4.9 1.9",
      "M7.8 4.7a6.14 6.14 0 0 0-.8 7.5",
      "M10 9A2 2 0 1 0 14 9A2 2 0 1 0 10 9Z",
      "M16.2 4.8c2 2 2.26 5.11.8 7.47",
      "M19.1 1.9a9.96 9.96 0 0 1 0 14.1",
      "M9.5 18h5",
      "m8 22 4-11 4 11"
    ]
  },
  image: {
    label: "Images",
    paths: [
      "M5 3H19A2 2 0 0 1 21 5V19A2 2 0 0 1 19 21H5A2 2 0 0 1 3 19V5A2 2 0 0 1 5 3Z",
      "M7 9A2 2 0 1 0 11 9A2 2 0 1 0 7 9Z",
      "m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"
    ]
  },
  video: {
    label: "Video",
    paths: [
      "m16 13 5.223 3.482a.5.5 0 0 0 .777-.416V7.87a.5.5 0 0 0-.752-.432L16 10.5",
      "M4 6H14A2 2 0 0 1 16 8V16A2 2 0 0 1 14 18H4A2 2 0 0 1 2 16V8A2 2 0 0 1 4 6Z"
    ]
  },
  inbox: {
    label: "Inbox",
    paths: [
      "M22 12L16 12L14 15L10 15L8 12L2 12",
      "M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"
    ]
  },
  send: {
    label: "Send",
    paths: [
      "M14.536 21.686a.5.5 0 0 0 .937-.024l6.5-19a.496.496 0 0 0-.635-.635l-19 6.5a.5.5 0 0 0-.024.937l7.93 3.18a2 2 0 0 1 1.112 1.11z",
      "m21.854 2.147-10.94 10.939"
    ]
  },
  split: {
    label: "Router",
    paths: ["M16 3h5v5", "M8 3H3v5", "M12 22v-8.3a4 4 0 0 0-1.172-2.872L3 3", "m15 9 6-6"]
  },
  filter: { label: "Filter", paths: ["M22 3L2 3L10 12.46L10 19L14 21L14 12.46L22 3Z"] },
  landmark: {
    label: "Bank",
    paths: [
      "M3 22L21 22",
      "M6 18L6 11",
      "M10 18L10 11",
      "M14 18L14 11",
      "M18 18L18 11",
      "M12 2L20 7L4 7Z"
    ]
  },
  "building-2": {
    label: "Organisation",
    paths: [
      "M6 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18Z",
      "M6 12H4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2",
      "M18 9h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-2",
      "M10 6h4",
      "M10 10h4",
      "M10 14h4",
      "M10 18h4"
    ]
  },
  earth: {
    label: "Global",
    paths: [
      "M21.54 15H17a2 2 0 0 0-2 2v4.54",
      "M7 3.34V5a3 3 0 0 0 3 3a2 2 0 0 1 2 2c0 1.1.9 2 2 2a2 2 0 0 0 2-2c0-1.1.9-2 2-2h3.17",
      "M11 21.95V18a2 2 0 0 0-2-2a2 2 0 0 1-2-2v-1a2 2 0 0 0-2-2H2.05",
      "M2 12A10 10 0 1 0 22 12A10 10 0 1 0 2 12Z"
    ]
  },
  "file-text": {
    label: "Document",
    paths: [
      "M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z",
      "M14 2v4a2 2 0 0 0 2 2h4",
      "M10 9H8",
      "M16 13H8",
      "M16 17H8"
    ]
  },
  "calendar-clock": {
    label: "Cron",
    paths: [
      "M21 7.5V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h3.5",
      "M16 2v4",
      "M8 2v4",
      "M3 10h5",
      "M17.5 17.5 16 16.3V14",
      "M10 16A6 6 0 1 0 22 16A6 6 0 1 0 10 16Z"
    ]
  },
  // (MavisDraw's own, not Lucide's)
  lambda: {
    label: "Function",
    paths: ["M7.5 4H9A2 2 0 0 1 10.9 5.3L15.6 18.7A2 2 0 0 0 17.5 20H18", "M12 8.6L6.5 20"]
  },
  "arrow-right-left": {
    label: "Gateway",
    paths: ["m16 3 4 4-4 4", "M20 7H4", "m8 21-4-4 4-4", "M4 17h16"]
  },
  "id-card": {
    label: "Directory",
    paths: [
      "M16 10h2",
      "M16 14h2",
      "M6.17 15a3 3 0 0 1 5.66 0",
      "M7 11A2 2 0 1 0 11 11A2 2 0 1 0 7 11Z",
      "M4 5H20A2 2 0 0 1 22 7V17A2 2 0 0 1 20 19H4A2 2 0 0 1 2 17V7A2 2 0 0 1 4 5Z"
    ]
  }
};

// ../export/src/paths.ts
var f = (n) => String(Math.round(n * 100) / 100);
var clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
var line = (x1, y1, x2, y2) => `M ${f(x1)} ${f(y1)} L ${f(x2)} ${f(y2)}`;
var poly = (pts, close = false) => pts.map(([x, y], i) => `${i ? "L" : "M"} ${f(x)} ${f(y)}`).join(" ") + (close ? " Z" : "");
function roundRect(x, y, w, h, r) {
  const rr = clamp(r, 0, Math.min(w, h) / 2);
  if (rr === 0)
    return poly(
      [
        [x, y],
        [x + w, y],
        [x + w, y + h],
        [x, y + h]
      ],
      true
    );
  return [
    `M ${f(x + rr)} ${f(y)}`,
    `L ${f(x + w - rr)} ${f(y)}`,
    `A ${f(rr)} ${f(rr)} 0 0 1 ${f(x + w)} ${f(y + rr)}`,
    `L ${f(x + w)} ${f(y + h - rr)}`,
    `A ${f(rr)} ${f(rr)} 0 0 1 ${f(x + w - rr)} ${f(y + h)}`,
    `L ${f(x + rr)} ${f(y + h)}`,
    `A ${f(rr)} ${f(rr)} 0 0 1 ${f(x)} ${f(y + h - rr)}`,
    `L ${f(x)} ${f(y + rr)}`,
    `A ${f(rr)} ${f(rr)} 0 0 1 ${f(x + rr)} ${f(y)} Z`
  ].join(" ");
}
function roundPoly(corners, r) {
  const TIP = 2.5;
  const n = corners.length;
  const parts = corners.map(([x, y], i) => {
    const [ax, ay] = corners[(i + n - 1) % n];
    const [bx, by] = corners[(i + 1) % n];
    const a = Math.hypot(ax - x, ay - y);
    const b = Math.hypot(bx - x, by - y);
    const go = i ? "L" : "M";
    if (!(a > 0) || !(b > 0)) return `${go} ${f(x)} ${f(y)}`;
    const [ux, uy, vx, vy] = [(ax - x) / a, (ay - y) / a, (bx - x) / b, (by - y) / b];
    const half = Math.acos(clamp(ux * vx + uy * vy, -1, 1)) / 2;
    const [sin, tan] = [Math.sin(half), Math.tan(half)];
    const rr = Math.min(r, Math.min(a, b) * 0.45 * tan, sin < 0.999 ? TIP / (1 / sin - 1) : 0);
    if (!(rr > 0.2)) return `${go} ${f(x)} ${f(y)}`;
    const back = rr / tan;
    const sweep = ux * vy - uy * vx < 0 ? 1 : 0;
    return `${go} ${f(x + ux * back)} ${f(y + uy * back)} A ${f(rr)} ${f(rr)} 0 0 ${sweep} ${f(x + vx * back)} ${f(y + vy * back)}`;
  });
  return `${parts.join(" ")} Z`;
}
function placed(d, x, y, size) {
  const k = size / 24;
  const t = d.trim().split(/\s+/);
  const out = [];
  for (let i = 0; i < t.length; ) {
    const cmd = t[i++];
    out.push(cmd);
    if (cmd === "A") {
      out.push(f(Number(t[i++]) * k), f(Number(t[i++]) * k), t[i++], t[i++], t[i++]);
    }
    if (cmd !== "Z") out.push(f(x + Number(t[i++]) * k), f(y + Number(t[i++]) * k));
  }
  return out.join(" ");
}
var ellipse = (cx, cy, rx, ry) => `M ${f(cx - rx)} ${f(cy)} A ${f(rx)} ${f(ry)} 0 1 0 ${f(cx + rx)} ${f(cy)} A ${f(rx)} ${f(ry)} 0 1 0 ${f(cx - rx)} ${f(cy)} Z`;
var circle = (cx, cy, r) => ellipse(cx, cy, r, r);
function tileBox(w, h, cy = h / 2) {
  const size = clamp(Math.min(h * 0.5, w * 0.24), 16, 40);
  const x = clamp((h - size) / 2, 6, 14);
  return { x, y: cy - size / 2, size, inset: x + size + 2 };
}

// ../export/src/basicShapes.ts
var NO_INSETS = { top: 0, right: 0, bottom: 0, left: 0 };
var softCorner = (w, h) => clamp(Math.min(w, h) * 0.1, 2, 10);
var outline = (w, h, corners) => ({
  body: roundPoly(corners, softCorner(w, h)),
  details: []
});
var shape = (definition) => ({ ...definition, category: "Shapes", takesIcon: true });
var scaled = (corners, w, h) => corners.map(([x, y]) => [x * w, y * h]);
var PENTAGON = [
  [0.5, 0],
  [1, 0.382],
  [0.809, 1],
  [0.191, 1],
  [0, 0.382]
];
var INNER = 0.46;
var STAR = PENTAGON.flatMap((point, i) => {
  const turn = (i + 0.5) * 2 * Math.PI / 5;
  return [point, [0.5 + 0.5257 * INNER * Math.sin(turn), 0.5528 - 0.5528 * INNER * Math.cos(turn)]];
});
var CLOUD = { width: 180, height: 112 };
var PUFFS = [
  { x: 32, y: 80, r: 32 },
  { x: 60, y: 48, r: 30 },
  { x: 107, y: 42, r: 42 },
  { x: 146, y: 78, r: 34 }
];
function crossing(a, b) {
  const d = Math.hypot(b.x - a.x, b.y - a.y);
  const along = (d * d + a.r * a.r - b.r * b.r) / (2 * d);
  const off = Math.sqrt(Math.max(0, a.r * a.r - along * along));
  const [ux, uy] = [(b.x - a.x) / d, (b.y - a.y) / d];
  return [a.x + ux * along + uy * off, a.y + uy * along - ux * off];
}
function cloudPath(w, h) {
  const [kx, ky] = [w / CLOUD.width, h / CLOUD.height];
  const at = ([x, y]) => `${f(x * kx)} ${f(y * ky)}`;
  const last = PUFFS[PUFFS.length - 1];
  const arcs = PUFFS.map((puff, i) => {
    const next = PUFFS[i + 1];
    const to = next ? crossing(puff, next) : [last.x, last.y + last.r];
    return `A ${f(puff.r * kx)} ${f(puff.r * ky)} 0 0 1 ${at(to)}`;
  });
  return `M ${at([PUFFS[0].x, PUFFS[0].y + PUFFS[0].r])} ${arcs.join(" ")} Z`;
}
function wave(x, y, w, a) {
  const c = w / 2;
  const r = f(c * c / (8 * a) + a / 2);
  return `L ${f(x + w)} ${f(y)} A ${r} ${r} 0 0 0 ${f(x + c)} ${f(y)} A ${r} ${r} 0 0 1 ${f(x)} ${f(y)}`;
}
var pageTop = (x, y, right, r) => `M ${f(x)} ${f(y + r)} A ${f(r)} ${f(r)} 0 0 1 ${f(x + r)} ${f(y)} L ${f(right - r)} ${f(y)} A ${f(r)} ${f(r)} 0 0 1 ${f(right)} ${f(y + r)}`;
var waveHeight = (h) => clamp(h * 0.12, 2, 16);
var slant = (w, h) => Math.min(w * 0.22, h * 0.45);
var arrowHead = (w, h, heads = 1) => Math.min(w * 0.7 / heads, h * 0.6);
var SHAFT = 0.22;
var tailHeight = (h) => clamp(h * 0.22, 4, 28);
var cubeDepth = (w, h) => clamp(Math.min(w, h) * 0.18, 4, 28);
var tabHeight = (h) => clamp(h * 0.16, 4, 18);
var sheet = (w, h) => clamp(Math.min(w, h) * 0.07, 2, 8);
var sideBar = (w) => clamp(w * 0.09, 4, 14);
var lifelineHead = (h) => Math.min(40, h * 0.5);
function dashesDown(x, from, to) {
  const step = Math.max(11, (to - from) / 300);
  const parts = [];
  for (let y = from; y < to; y += step) parts.push(line(x, y, x, Math.min(to, y + step * 0.6)));
  return parts.join(" ");
}
function titleCorner(w, h) {
  const height = clamp(h * 0.25, 12, 28);
  return { width: clamp(w * 0.4, 24, 130), height, cut: Math.min(10, height * 0.45) };
}
function braceLine(w, h) {
  const r = Math.min(w / 2, h / 4);
  const [m, x] = [h / 2, w / 2];
  const turn = (sweep, tx, ty) => `A ${f(w / 2)} ${f(r)} 0 0 ${sweep} ${f(tx)} ${f(ty)}`;
  return [
    `M ${f(w)} 0 ${turn(0, x, r)} L ${f(x)} ${f(m - r)} ${turn(1, 0, m)} ${turn(1, x, m + r)} L ${f(x)} ${f(h - r)} ${turn(0, w, h)}`,
    `${turn(1, x, h - r)} L ${f(x)} ${f(m + r)} ${turn(0, 0, m)} ${turn(0, x, m - r)} L ${f(x)} ${f(r)} ${turn(1, w, 0)}`
  ];
}
var SHAPES = [
  shape({
    id: "pill",
    name: "Pill",
    description: "A box with round ends: where a flow starts or stops.",
    size: { width: 160, height: 64 },
    keywords: "pill stadium terminator start end stop capsule rounded",
    paths: (w, h) => ({ body: roundRect(0, 0, w, h, Math.min(w, h) / 2), details: [] }),
    insets: (w, h) => ({
      ...NO_INSETS,
      left: Math.min(w, h) * 0.15,
      right: Math.min(w, h) * 0.15
    })
  }),
  shape({
    id: "parallelogram",
    name: "Parallelogram",
    description: "A slanted box: something going in or coming out of a flow.",
    size: { width: 180, height: 80 },
    keywords: "parallelogram input output io data slanted",
    paths: (w, h) => {
      const k = slant(w, h);
      return outline(w, h, [
        [k, 0],
        [w, 0],
        [w - k, h],
        [0, h]
      ]);
    },
    insets: (w, h) => ({ ...NO_INSETS, left: slant(w, h) * 0.6, right: slant(w, h) * 0.6 })
  }),
  shape({
    id: "trapezoid",
    name: "Trapezoid",
    description: "A box narrower at the top: a manual step, or things coming together.",
    size: { width: 180, height: 80 },
    keywords: "trapezoid trapezium manual operation funnel",
    paths: (w, h) => {
      const k = slant(w, h);
      return outline(w, h, [
        [k, 0],
        [w - k, 0],
        [w, h],
        [0, h]
      ]);
    },
    insets: (w, h) => ({ ...NO_INSETS, left: slant(w, h) * 0.6, right: slant(w, h) * 0.6 })
  }),
  shape({
    id: "hexagon",
    name: "Hexagon",
    description: "A six-sided box: preparation, a condition, or a bounded part of a system.",
    size: { width: 160, height: 96 },
    keywords: "hexagon six sides preparation port adapter",
    paths: (w, h) => {
      const k = Math.min(w * 0.25, h * 0.29);
      return outline(w, h, [
        [k, 0],
        [w - k, 0],
        [w, h / 2],
        [w - k, h],
        [k, h],
        [0, h / 2]
      ]);
    },
    insets: (w, h) => {
      const k = Math.min(w * 0.25, h * 0.29) * 0.6;
      return { ...NO_INSETS, left: k, right: k };
    }
  }),
  shape({
    id: "pentagon",
    name: "Pentagon",
    description: "A five-sided shape, its point at the top.",
    size: { width: 160, height: 150 },
    keywords: "pentagon five sides",
    paths: (w, h) => outline(w, h, scaled(PENTAGON, w, h)),
    insets: (w, h) => ({ top: h * 0.24, right: w * 0.1, bottom: 0, left: w * 0.1 })
  }),
  shape({
    id: "octagon",
    name: "Octagon",
    description: "An eight-sided shape, like a stop sign.",
    size: { width: 130, height: 130 },
    keywords: "octagon eight sides stop sign",
    paths: (w, h) => {
      const k = Math.min(w, h) * 0.293;
      return outline(w, h, [
        [k, 0],
        [w - k, 0],
        [w, k],
        [w, h - k],
        [w - k, h],
        [k, h],
        [0, h - k],
        [0, k]
      ]);
    },
    insets: (w, h) => {
      const k = Math.min(w, h) * 0.06;
      return { top: k, right: k, bottom: k, left: k };
    }
  }),
  shape({
    id: "star",
    name: "Star",
    description: "A five-pointed star, to make something stand out.",
    size: { width: 170, height: 162 },
    keywords: "star favourite favorite highlight important rating",
    paths: (w, h) => outline(w, h, scaled(STAR, w, h)),
    insets: (w, h) => ({ top: h * 0.32, right: w * 0.22, bottom: h * 0.2, left: w * 0.22 })
  }),
  shape({
    id: "cross",
    name: "Cross",
    description: "A plus sign: something added, or a first-aid cross.",
    size: { width: 140, height: 140 },
    keywords: "cross plus add medical health",
    paths: (w, h) => {
      const k = Math.min(w, h) * 0.3;
      return outline(w, h, [
        [k, 0],
        [w - k, 0],
        [w - k, k],
        [w, k],
        [w, h - k],
        [w - k, h - k],
        [w - k, h],
        [k, h],
        [k, h - k],
        [0, h - k],
        [0, k],
        [k, k]
      ]);
    },
    insets: (w, h) => {
      const k = Math.min(w, h) * 0.3;
      return { ...NO_INSETS, top: k, bottom: k };
    }
  }),
  shape({
    id: "cloud",
    name: "Cloud",
    description: "A cloud: a network, the internet, or anything out of sight.",
    size: CLOUD,
    keywords: "cloud internet network web outside",
    paths: (w, h) => ({ body: cloudPath(w, h), details: [] }),
    insets: (w, h) => ({ top: h * 0.2, right: w * 0.1, bottom: h * 0.04, left: w * 0.1 })
  }),
  shape({
    id: "speech-bubble",
    name: "Speech bubble",
    description: "What someone says, or a note pointing at something.",
    size: { width: 180, height: 104 },
    keywords: "speech bubble callout comment say quote chat",
    paths: (w, h) => {
      const tail = tailHeight(h);
      const b = h - tail;
      const r = Math.min(14, b / 2, w * 0.1);
      const c = (x2, y) => `A ${f(r)} ${f(r)} 0 0 1 ${f(x2)} ${f(y)}`;
      const x = Math.max(r, w * 0.17);
      const t = Math.min(3, tail * 0.15);
      return {
        body: [
          `M ${f(r)} 0 L ${f(w - r)} 0`,
          c(w, r),
          `L ${f(w)} ${f(b - r)}`,
          c(w - r, b),
          `L ${f(x + tail * 1.1)} ${f(b)} L ${f(x + t * 1.5)} ${f(h - t * 0.4)}`,
          `A ${f(t)} ${f(t)} 0 0 1 ${f(x)} ${f(h - t * 1.2)} L ${f(x)} ${f(b)} L ${f(r)} ${f(b)}`,
          c(0, b - r),
          `L 0 ${f(r)}`,
          c(r, 0),
          "Z"
        ].join(" "),
        details: []
      };
    },
    insets: (_w, h) => ({ ...NO_INSETS, bottom: tailHeight(h) })
  }),
  shape({
    id: "subprocess",
    name: "Subprocess",
    description: "A step that is a flow of its own, described somewhere else.",
    size: { width: 180, height: 80 },
    keywords: "subprocess predefined process subroutine module double",
    paths: (w, h) => {
      const k = sideBar(w);
      return {
        body: roundRect(0, 0, w, h, softCorner(w, h)),
        details: [line(k, 0, k, h), line(w - k, 0, w - k, h)]
      };
    },
    insets: (w) => ({ ...NO_INSETS, left: sideBar(w), right: sideBar(w) })
  }),
  shape({
    id: "document",
    name: "Document",
    description: "A page: a report, a file, or anything written down.",
    size: { width: 160, height: 104 },
    keywords: "document page paper report file doc",
    paths: (w, h) => {
      const a = waveHeight(h);
      return {
        body: `${pageTop(0, 0, w, softCorner(w, h))} ${wave(0, h - a, w, a)} Z`,
        details: []
      };
    },
    insets: (_w, h) => ({ ...NO_INSETS, bottom: waveHeight(h) })
  }),
  shape({
    id: "documents",
    name: "Documents",
    description: "A pile of pages: several reports or files.",
    size: { width: 170, height: 116 },
    keywords: "documents multiple pages papers files stack",
    paths: (w, h) => {
      const s = sheet(w, h);
      const a = waveHeight(h);
      const right = w - 2 * s;
      const low = h - a;
      const r = softCorner(w, h) * 0.7;
      const turn = (x, y) => `A ${f(r)} ${f(r)} 0 0 1 ${f(x)} ${f(y)}`;
      const behind = (n) => `L ${f(n * s)} ${f((2 - n) * s + r)} ${turn(n * s + r, (2 - n) * s)} L ${f(right + n * s - r)} ${f((2 - n) * s)} ${turn(right + n * s, (2 - n) * s + r)} `;
      return {
        // The front page, and what shows of the two behind it
        body: `M 0 ${f(2 * s + r)} ${turn(r, 2 * s)} L ${f(s)} ${f(2 * s)} L ${f(s)} ${f(s + r)} ${turn(s + r, s)} L ${f(2 * s)} ${f(s)} ${behind(2)}L ${f(w)} ${f(low - 2 * s)} L ${f(w - s)} ${f(low - 2 * s)} L ${f(w - s)} ${f(low - s)} L ${f(right)} ${f(low - s)} ${wave(0, low, right, a)} Z`,
        details: [
          `M ${f(s)} ${f(2 * s)} L ${f(right - r)} ${f(2 * s)} ${turn(right, 2 * s + r)} L ${f(right)} ${f(low - s)}`,
          `M ${f(2 * s)} ${f(s)} L ${f(w - s - r)} ${f(s)} ${turn(w - s, s + r)} L ${f(w - s)} ${f(low - 2 * s)}`
        ]
      };
    },
    insets: (w, h) => ({
      top: 2 * sheet(w, h),
      right: 2 * sheet(w, h),
      bottom: waveHeight(h),
      left: 0
    })
  }),
  shape({
    id: "manual-input",
    name: "Manual input",
    description: "A box with a sloping top: something a person types in.",
    size: { width: 180, height: 90 },
    keywords: "manual input keyboard form entry sloping",
    paths: (w, h) => outline(w, h, [
      [0, Math.min(h * 0.25, 30)],
      [w, 0],
      [w, h],
      [0, h]
    ]),
    insets: (_w, h) => ({ ...NO_INSETS, top: Math.min(h * 0.25, 30) * 0.7 })
  }),
  shape({
    id: "step",
    name: "Step",
    description: "A chevron: one stage of a process that moves along.",
    size: { width: 200, height: 80 },
    keywords: "step chevron stage phase process timeline",
    paths: (w, h) => {
      const k = Math.min(w * 0.22, h * 0.4);
      return outline(w, h, [
        [0, 0],
        [w - k, 0],
        [w, h / 2],
        [w - k, h],
        [0, h],
        [k, h / 2]
      ]);
    },
    insets: (w, h) => {
      const k = Math.min(w * 0.22, h * 0.4);
      return { ...NO_INSETS, left: k * 0.9, right: k * 0.6 };
    }
  }),
  shape({
    id: "arrow-right",
    name: "Right arrow",
    description: "A block arrow pointing right, with room for words.",
    size: { width: 190, height: 96 },
    keywords: "arrow right block next forward",
    paths: (w, h) => {
      const d = arrowHead(w, h);
      const s = h * SHAFT;
      return outline(w, h, [
        [0, s],
        [w - d, s],
        [w - d, 0],
        [w, h / 2],
        [w - d, h],
        [w - d, h - s],
        [0, h - s]
      ]);
    },
    insets: (w, h) => ({
      top: h * SHAFT,
      right: arrowHead(w, h) * 0.4,
      bottom: h * SHAFT,
      left: 0
    })
  }),
  shape({
    id: "arrow-left",
    name: "Left arrow",
    description: "A block arrow pointing left, with room for words.",
    size: { width: 190, height: 96 },
    keywords: "arrow left block back previous",
    paths: (w, h) => {
      const d = arrowHead(w, h);
      const s = h * SHAFT;
      return outline(w, h, [
        [w, s],
        [d, s],
        [d, 0],
        [0, h / 2],
        [d, h],
        [d, h - s],
        [w, h - s]
      ]);
    },
    insets: (w, h) => ({
      top: h * SHAFT,
      right: 0,
      bottom: h * SHAFT,
      left: arrowHead(w, h) * 0.4
    })
  }),
  shape({
    id: "arrow-up",
    name: "Up arrow",
    description: "A block arrow pointing up, with room for words.",
    size: { width: 130, height: 150 },
    keywords: "arrow up block increase rise",
    paths: (w, h) => {
      const d = arrowHead(h, w);
      const s = w * SHAFT;
      return outline(w, h, [
        [w / 2, 0],
        [w, d],
        [w - s, d],
        [w - s, h],
        [s, h],
        [s, d],
        [0, d]
      ]);
    },
    insets: (w, h) => ({
      top: arrowHead(h, w) * 0.6,
      right: w * SHAFT,
      bottom: 0,
      left: w * SHAFT
    })
  }),
  shape({
    id: "arrow-down",
    name: "Down arrow",
    description: "A block arrow pointing down, with room for words.",
    size: { width: 130, height: 150 },
    keywords: "arrow down block decrease drop",
    paths: (w, h) => {
      const d = arrowHead(h, w);
      const s = w * SHAFT;
      return outline(w, h, [
        [s, 0],
        [w - s, 0],
        [w - s, h - d],
        [w, h - d],
        [w / 2, h],
        [0, h - d],
        [s, h - d]
      ]);
    },
    insets: (w, h) => ({
      top: 0,
      right: w * SHAFT,
      bottom: arrowHead(h, w) * 0.6,
      left: w * SHAFT
    })
  }),
  shape({
    id: "arrow-both",
    name: "Two-way arrow",
    description: "A block arrow pointing both ways, with room for words.",
    size: { width: 230, height: 96 },
    keywords: "arrow double both two-way left right exchange sync",
    paths: (w, h) => {
      const d = arrowHead(w, h, 2);
      const s = h * SHAFT;
      return outline(w, h, [
        [0, h / 2],
        [d, 0],
        [d, s],
        [w - d, s],
        [w - d, 0],
        [w, h / 2],
        [w - d, h],
        [w - d, h - s],
        [d, h - s],
        [d, h]
      ]);
    },
    insets: (w, h) => {
      const side = arrowHead(w, h, 2) * 0.4;
      return { top: h * SHAFT, right: side, bottom: h * SHAFT, left: side };
    }
  }),
  shape({
    id: "cube",
    name: "Cube",
    description: "A solid block: a machine, a node, or a package.",
    size: { width: 150, height: 120 },
    keywords: "cube box 3d block server node machine package",
    paths: (w, h) => {
      const k = cubeDepth(w, h);
      const front = [
        [0, k],
        [w - k, k],
        [w - k, h]
      ];
      return {
        body: roundPoly(
          [
            [0, k],
            [k, 0],
            [w, 0],
            [w, h - k],
            [w - k, h],
            [0, h]
          ],
          softCorner(w, h) * 0.6
        ),
        shade: [
          poly(
            [
              [w - k, k],
              [w, 0],
              [w, h - k],
              [w - k, h]
            ],
            true
          )
        ],
        // (To where its rounded corner is)
        details: [poly(front), line(w - k, k, w - 1, 1)]
      };
    },
    insets: (w, h) => ({ ...NO_INSETS, top: cubeDepth(w, h), right: cubeDepth(w, h) })
  }),
  shape({
    id: "folder",
    name: "Folder",
    description: "A folder with a tab: files, or a package of things kept together.",
    size: { width: 160, height: 110 },
    keywords: "folder package directory tab namespace uml",
    paths: (w, h) => {
      const t = tabHeight(h);
      const tab = w * 0.38;
      const r = softCorner(w, h);
      const corners = [
        [0, 0],
        [tab, 0],
        [tab + t * 0.8, t],
        [w, t],
        [w, h],
        [0, h]
      ];
      const back = Math.min(t * 0.5, r);
      return {
        body: roundPoly(corners, r),
        // The tab, behind the front
        shade: [
          `M 0 ${f(t)} L 0 ${f(back)} A ${f(back)} ${f(back)} 0 0 1 ${f(back)} 0 L ${f(tab - 2)} 0 L ${f(tab + t * 0.8)} ${f(t)} Z`
        ],
        details: [line(0, t, tab + t * 0.8, t)]
      };
    },
    insets: (_w, h) => ({ ...NO_INSETS, top: tabHeight(h) })
  }),
  shape({
    id: "lifeline",
    name: "Lifeline",
    description: "Who takes part in a sequence, with their time running down: messages go across.",
    size: { width: 130, height: 320 },
    keywords: "lifeline sequence diagram participant actor uml time",
    paths: (w, h) => {
      const head = lifelineHead(h);
      return {
        body: roundRect(0, 0, w, head, softCorner(w, head)),
        details: [dashesDown(w / 2, head, h)]
      };
    },
    insets: (_w, h) => ({ ...NO_INSETS, bottom: h - lifelineHead(h) }),
    iconTile: (w, h) => tileBox(w, lifelineHead(h)),
    // (Messages meet the line itself)
    outline: (w, h) => {
      const head = lifelineHead(h);
      const strip = [
        [w / 2 - 1, head],
        [w / 2 + 1, head],
        [w / 2 + 1, h],
        [w / 2 - 1, h]
      ];
      return `${roundRect(0, 0, w, head, softCorner(w, head))} ${poly(strip, true)}`;
    }
  }),
  shape({
    id: "titled-box",
    name: "Titled box",
    description: "A box with its title in the corner: a choice or a loop in a sequence, or a part.",
    size: { width: 320, height: 200 },
    keywords: "titled box frame fragment sequence diagram alt loop opt uml",
    paths: (w, h) => {
      const t = titleCorner(w, h);
      const corner = [
        [0, t.height],
        [t.width - t.cut, t.height],
        [t.width, t.height - t.cut],
        [t.width, 0]
      ];
      const rest = [
        [t.width, 0],
        [w, 0],
        [w, h],
        [0, h],
        [0, t.height]
      ];
      return { body: poly([[0, 0], ...corner], true), open: poly(rest), details: [] };
    },
    outline: (w, h) => roundRect(0, 0, w, h, 0),
    insets: (w, h) => {
      const t = titleCorner(w, h);
      return { ...NO_INSETS, right: w - t.width, bottom: h - t.height };
    }
  }),
  shape({
    id: "brace",
    name: "Curly bracket",
    description: "A curly bracket: takes things beside it together, for a word about all of them.",
    size: { width: 28, height: 180 },
    keywords: "brace curly bracket group together accolade",
    paths: (w, h) => ({ body: "", open: braceLine(w, h)[0], details: [] }),
    // There and back along it: what's between it and its ends isn't on it
    outline: (w, h) => braceLine(w, h).join(" "),
    // (Its words are beside its point)
    insets: (w) => ({ ...NO_INSETS, left: -150, right: w })
  })
];

// ../export/src/stencils.ts
function topBand(w, depth, r) {
  const rr = clamp(r, 0, Math.min(w / 2, depth));
  return `M 0 ${f(depth)} L 0 ${f(rr)} A ${f(rr)} ${f(rr)} 0 0 1 ${f(rr)} 0 L ${f(w - rr)} 0 A ${f(rr)} ${f(rr)} 0 0 1 ${f(w)} ${f(rr)} L ${f(w)} ${f(depth)} Z`;
}
var NO_INSETS2 = { top: 0, right: 0, bottom: 0, left: 0 };
var pipeEnd = (w, h) => clamp(Math.min(w * 0.12, h * 0.25), 2, 18);
function pipe(w, h) {
  const rx = pipeEnd(w, h);
  const ry = h / 2;
  return {
    rx,
    body: `M ${f(rx)} 0 L ${f(w - rx)} 0 A ${f(rx)} ${f(ry)} 0 0 1 ${f(w - rx)} ${f(h)} L ${f(rx)} ${f(h)} A ${f(rx)} ${f(ry)} 0 0 1 ${f(rx)} 0 Z`,
    rim: `M ${f(w - rx)} 0 A ${f(rx)} ${f(ry)} 0 0 0 ${f(w - rx)} ${f(h)}`,
    /** The end facing you */
    cap: ellipse(w - rx, ry, rx, ry)
  };
}
function flap(w, d, k) {
  const [dx, dy] = [w / 2 - k, d - k];
  const len = Math.hypot(dx, dy) || 1;
  const back = Math.min(8, len * 0.3);
  const [bx, by] = [dx / len * back, dy / len * back];
  const r = back * (dx / dy);
  return `M ${f(k)} ${f(k)} L ${f(w / 2 - bx)} ${f(d - by)} A ${f(r)} ${f(r)} 0 0 0 ${f(w / 2 + bx)} ${f(d - by)} L ${f(w - k)} ${f(k)}`;
}
function drum(w, h, ry) {
  return {
    body: `M 0 ${f(ry)} L 0 ${f(h - ry)} A ${f(w / 2)} ${f(ry)} 0 0 0 ${f(w)} ${f(h - ry)} L ${f(w)} ${f(ry)} A ${f(w / 2)} ${f(ry)} 0 0 0 0 ${f(ry)} Z`,
    lid: ellipse(w / 2, ry, w / 2, ry)
  };
}
var lidDepth = (w, h) => clamp(Math.min(h * 0.12, w * 0.25), 2, 18);
function cacheTile(w, h) {
  const ry = lidDepth(w, h);
  const room = h - 3 * ry;
  const size = clamp(Math.min(room * 0.6, w * 0.22), 12, 40);
  const x = clamp(w * 0.07, 6, 14);
  return { x, y: ry * 2 + (room - size) / 2, size, inset: x + size + 2 };
}
var busTap = (h) => clamp(h * 0.2, 4, 16);
var warehouseBand = (h) => clamp(h * 0.1, 3, 14);
var boxCorner = (h) => Math.min(12, h * 0.2);
var tilePath = (t) => roundRect(t.x, t.y, t.size, t.size, t.size * 0.28);
var TILE_GLYPH = 0.62;
function glyphOnTile(t, glyph) {
  const size = t.size * TILE_GLYPH;
  const pad = (t.size - size) / 2;
  return {
    solid: [tilePath(t)],
    glyph: glyph.map((d) => placed(d, t.x + pad, t.y + pad, size)),
    glyphWidth: size / 24 * 2.1
  };
}
function glyphShape(glyph) {
  return {
    paths: (w, h) => ({
      body: roundRect(0, 0, w, h, boxCorner(h)),
      details: [],
      ...glyphOnTile(tileBox(w, h), glyph)
    }),
    insets: (w, h) => ({ ...NO_INSETS2, left: tileBox(w, h).inset })
  };
}
var GLYPHS = {
  // One way in, one of two ways out
  router: [
    "M 3 12 L 7 12 L 13 5.5 L 20 5.5",
    "M 17 2.5 L 20 5.5 L 17 8.5",
    "M 11 16.3 L 13 18.5 L 20 18.5",
    "M 17 15.5 L 20 18.5 L 17 21.5"
  ],
  splitter: [
    "M 3 12 L 21 12",
    "M 21 4.5 L 12.5 4.5 A 3.5 3.5 0 0 0 9 8 L 9 16 A 3.5 3.5 0 0 0 12.5 19.5 L 21 19.5"
  ],
  aggregator: [
    "M 3 4.5 L 9.5 4.5 A 3.5 3.5 0 0 1 13 8 L 13 16 A 3.5 3.5 0 0 1 9.5 19.5 L 3 19.5",
    "M 3 12 L 21 12",
    "M 17.5 8.5 L 21 12 L 17.5 15.5"
  ],
  // A square becomes a circle
  translator: [
    roundRect(2.5, 2.5, 8, 8, 1.8),
    circle(17.5, 17.5, 4),
    "M 14.5 6.5 L 15 6.5 A 2.5 2.5 0 0 1 17.5 9 L 17.5 10",
    "M 6.5 14 L 6.5 15 A 2.5 2.5 0 0 0 9 17.5 L 9.8 17.5"
  ],
  filter: ["M 3 4 L 21 4 L 14.2 12 L 14.2 18 L 9.8 20.5 L 9.8 12 Z"],
  // Through the one opening in a wall
  gateway: [
    "M 12 2.5 L 12 7",
    "M 12 17 L 12 21.5",
    "M 3 12 L 21 12",
    "M 17.5 8.5 L 21 12 L 17.5 15.5"
  ],
  clock: [circle(12, 12, 9), "M 12 6.8 L 12 12 L 15.4 13.9"],
  search: [circle(10.5, 10.5, 6.8), "M 15.6 15.6 L 20.8 20.8"],
  bolt: ["M 13.2 2.5 L 4.5 13.6 L 11.2 13.6 L 10.4 21.5 L 19.5 10 L 12.6 10 Z"],
  cross: ["M 6 6 L 18 18", "M 18 6 L 6 18"]
};
var STENCILS = [
  // Messaging
  {
    id: "topic",
    name: "Topic (pub-sub)",
    category: "Messaging",
    description: "Publish-subscribe channel: every subscriber gets its own copy of each message (SNS, Pub/Sub, NATS subjects).",
    tone: "messaging",
    size: { width: 210, height: 64 },
    keywords: "topic publish subscribe pubsub pub-sub broadcast fan-out sns channel",
    paths: (w, h) => {
      const fan = clamp(w * 0.16, 14, 34);
      const p = pipe(w - fan, h);
      const x0 = w - fan;
      const dot = clamp(h * 0.06, 2.5, 4.5);
      const spread = Math.min(h * 0.34, fan);
      const ends = [-spread, 0, spread].map((dy) => [w - dot, h / 2 + dy]);
      return {
        body: p.body,
        // A copy to every subscriber
        shade: [p.cap],
        solid: ends.map(([x, y]) => circle(x, y, dot)),
        details: ends.map(([x, y]) => line(x0, h / 2, x, y))
      };
    },
    outline: (w, h) => {
      const fan = clamp(w * 0.16, 14, 34);
      const spread = Math.min(h * 0.34, fan);
      return `${pipe(w - fan, h).body} ${poly(
        [
          [w - fan - pipeEnd(w - fan, h), h / 2 - spread],
          [w, h / 2 - spread],
          [w, h / 2 + spread],
          [w - fan - pipeEnd(w - fan, h), h / 2 + spread]
        ],
        true
      )}`;
    },
    insets: (w, h) => {
      const fan = clamp(w * 0.16, 14, 34);
      const rx = pipeEnd(w - fan, h);
      return { ...NO_INSETS2, left: rx, right: fan + rx * 2 };
    }
  },
  {
    id: "event-log",
    name: "Event stream",
    category: "Messaging",
    description: "An ordered, retained log of events that each consumer reads at its own pace (Kafka, Kinesis, Event Hubs).",
    tone: "messaging",
    size: { width: 190, height: 84 },
    keywords: "event stream log kafka kinesis pulsar redpanda partition append",
    paths: (w, h) => {
      const band = clamp(h * 0.3, 12, 26);
      const side = clamp(band * 0.4, 5, 10);
      const high = band - side * 0.6;
      const y = h - high - side;
      const n = clamp(Math.round(w / 26), 4, 12);
      const gap = clamp(high * 0.2, 2, 4);
      const wide = (w - side * 2 - gap * (n - 1)) / n;
      const cells = Array.from(
        { length: n },
        (_, i) => roundRect(side + i * (wide + gap), y, wide, high, Math.min(4, high * 0.25))
      );
      return {
        body: roundRect(0, 0, w, h, boxCorner(h)),
        // The records so far, and where the next one goes
        solid: cells.slice(0, -1),
        details: [cells[n - 1]]
      };
    },
    insets: (_w, h) => ({ ...NO_INSETS2, bottom: clamp(h * 0.3, 12, 26) })
  },
  {
    id: "dead-letter",
    name: "Dead-letter queue",
    category: "Messaging",
    description: "Dead-letter channel: where messages go when they can\u2019t be delivered or processed, to be looked at later.",
    tone: "failure",
    size: { width: 230, height: 72 },
    keywords: "dead letter dlq poison failed retry parking",
    paths: (w, h) => {
      const p = pipe(w, h);
      const r = clamp(h * 0.16, 6, 11);
      const cx = p.rx + r + 6;
      const g = r * 1.25;
      return {
        body: p.body,
        shade: [p.cap],
        solid: [circle(cx, h / 2, r)],
        glyph: GLYPHS.cross.map((d) => placed(d, cx - g / 2, h / 2 - g / 2, g)),
        glyphWidth: r * 0.2,
        details: []
      };
    },
    insets: (w, h) => {
      const rx = pipeEnd(w, h);
      return { ...NO_INSETS2, left: rx + clamp(h * 0.16, 6, 11) * 2 + 10, right: rx * 2 };
    }
  },
  {
    id: "message",
    name: "Message",
    category: "Messaging",
    description: "A message, command or event, as it travels between services.",
    tone: "messaging",
    size: { width: 130, height: 76 },
    keywords: "message event command envelope payload",
    paths: (w, h) => {
      const d = clamp(h * 0.36, 8, 28);
      const r = Math.min(10, h * 0.14);
      const k = r * 0.3;
      const point = roundPoly(
        [
          [k, k],
          [w - k, k],
          [w / 2, d + 4]
        ],
        8
      );
      return { body: roundRect(0, 0, w, h, r), shade: [point], details: [flap(w, d + 4, k)] };
    },
    insets: (_w, h) => ({ ...NO_INSETS2, top: clamp(h * 0.36, 8, 28) })
  },
  {
    id: "message-bus",
    name: "Message bus",
    category: "Messaging",
    description: "A shared backbone services publish to and subscribe from, so they needn\u2019t know each other (event bus, ESB).",
    tone: "messaging",
    size: { width: 260, height: 76 },
    keywords: "message bus event bus esb eventbridge event grid backbone",
    paths: (w, h) => {
      const top = busTap(h);
      const bh = h - top * 2;
      const dot = Math.min(4, top * 0.3);
      const above = [0.2, 0.5, 0.8].map((k) => w * k);
      const below = [0.35, 0.65].map((k) => w * k);
      return {
        body: roundRect(0, top, w, bh, Math.min(bh / 2, 14)),
        // What's plugged into it
        solid: [
          ...above.map((x) => circle(x, dot, dot)),
          ...below.map((x) => circle(x, h - dot, dot))
        ],
        details: [
          ...above.map((x) => line(x, dot, x, top)),
          ...below.map((x) => line(x, h - dot, x, top + bh))
        ]
      };
    },
    insets: (_w, h) => ({ top: busTap(h), bottom: busTap(h), left: 6, right: 6 })
  },
  {
    id: "router",
    name: "Router",
    category: "Messaging",
    description: "Content-based router: sends each message to one of several destinations, by what it contains.",
    tone: "messaging",
    size: { width: 190, height: 70 },
    keywords: "router content-based routing switch dispatch",
    ...glyphShape(GLYPHS.router)
  },
  {
    id: "splitter",
    name: "Splitter",
    category: "Messaging",
    description: "Breaks one message into several, one per item, for each to be handled on its own.",
    tone: "messaging",
    size: { width: 190, height: 70 },
    keywords: "splitter split fan-out batch items",
    ...glyphShape(GLYPHS.splitter)
  },
  {
    id: "aggregator",
    name: "Aggregator",
    category: "Messaging",
    description: "Collects related messages and combines them into one.",
    tone: "messaging",
    size: { width: 190, height: 70 },
    keywords: "aggregator aggregate combine join collect batch",
    ...glyphShape(GLYPHS.aggregator)
  },
  {
    id: "translator",
    name: "Translator",
    category: "Messaging",
    description: "Message translator: converts a message from one format or schema to another.",
    tone: "messaging",
    size: { width: 190, height: 70 },
    keywords: "translator transformer transform convert mapper adapter schema",
    ...glyphShape(GLYPHS.translator)
  },
  {
    id: "filter",
    name: "Filter",
    category: "Messaging",
    description: "Message filter: lets only the messages that match through, and drops the rest.",
    tone: "messaging",
    size: { width: 190, height: 70 },
    keywords: "filter predicate drop select",
    ...glyphShape(GLYPHS.filter)
  },
  {
    id: "gateway",
    name: "Gateway",
    category: "Messaging",
    description: "One entry point in front of other services: an API gateway, or a messaging gateway.",
    tone: "compute",
    size: { width: 190, height: 70 },
    keywords: "gateway api gateway ingress edge proxy entry",
    ...glyphShape(GLYPHS.gateway)
  },
  // Data
  {
    id: "cache",
    name: "Cache",
    category: "Data",
    description: "Fast, short-lived copies of data in memory, in front of a slower store (Redis, Memcached).",
    tone: "data",
    size: { width: 160, height: 96 },
    keywords: "cache redis memcached valkey in-memory",
    paths: (w, h) => {
      const d = drum(w, h, lidDepth(w, h));
      const tile = cacheTile(w, h);
      return {
        body: d.body,
        details: [],
        ...glyphOnTile(tile, GLYPHS.bolt),
        shade: [d.lid]
      };
    },
    insets: (w, h) => {
      const ry = lidDepth(w, h);
      return { top: ry * 2, bottom: ry, left: cacheTile(w, h).inset, right: 0 };
    }
  },
  {
    id: "object-store",
    name: "Object storage",
    category: "Data",
    description: "Files and blobs, kept by key in buckets (S3, Cloud Storage, Blob Storage).",
    tone: "data",
    size: { width: 160, height: 110 },
    keywords: "object storage bucket blob s3 gcs files",
    paths: (w, h) => {
      const ry = lidDepth(w, h);
      const t = w * 0.1;
      return {
        body: `M 0 ${f(ry)} L ${f(t)} ${f(h - ry)} A ${f(w / 2 - t)} ${f(ry)} 0 0 0 ${f(w - t)} ${f(h - ry)} L ${f(w)} ${f(ry)} A ${f(w / 2)} ${f(ry)} 0 0 0 0 ${f(ry)} Z`,
        // Looking into the bucket
        shade: [ellipse(w / 2, ry, w / 2, ry)],
        details: []
      };
    },
    insets: (w, h) => {
      const ry = lidDepth(w, h);
      return { top: ry * 2, bottom: ry, left: w * 0.1, right: w * 0.1 };
    }
  },
  {
    id: "search-index",
    name: "Search index",
    category: "Data",
    description: "Documents indexed for full-text and faceted search (Elasticsearch, OpenSearch).",
    tone: "data",
    size: { width: 160, height: 84 },
    keywords: "search index elasticsearch opensearch solr meilisearch typesense full-text",
    paths: (w, h) => {
      const fold = clamp(Math.min(w, h) * 0.22, 8, 18);
      const r = boxCorner(h) * 0.8;
      const c = (x, y) => `A ${f(r)} ${f(r)} 0 0 1 ${f(x)} ${f(y)}`;
      return {
        // A page with its corner turned down
        body: `M ${f(r)} 0 L ${f(w - fold)} 0 L ${f(w)} ${f(fold)} L ${f(w)} ${f(h - r)} ${c(w - r, h)} L ${f(r)} ${f(h)} ${c(0, h - r)} L 0 ${f(r)} ${c(r, 0)} Z`,
        shade: [
          poly(
            [
              [w - fold, 0],
              [w - fold, fold],
              [w, fold]
            ],
            true
          )
        ],
        details: [
          poly([
            [w - fold, 0],
            [w - fold, fold],
            [w, fold]
          ])
        ],
        ...glyphOnTile(tileBox(w, h), GLYPHS.search)
      };
    },
    insets: (w, h) => ({ ...NO_INSETS2, left: tileBox(w, h).inset, right: 4 })
  },
  {
    id: "warehouse",
    name: "Data warehouse",
    category: "Data",
    description: "Data gathered from many sources for analytics and reporting (Snowflake, BigQuery, Redshift).",
    tone: "data",
    size: { width: 180, height: 130 },
    keywords: "data warehouse lake lakehouse analytics snowflake bigquery redshift databricks olap",
    paths: (w, h) => {
      const ry = lidDepth(w, h);
      const gap = warehouseBand(h);
      const disk = (y) => `M 0 ${f(y)} A ${f(w / 2)} ${f(ry)} 0 0 0 ${f(w)} ${f(y)}`;
      const d = drum(w, h, ry);
      return {
        body: d.body,
        shade: [d.lid],
        details: [disk(ry + gap), disk(ry + gap * 2)]
      };
    },
    insets: (w, h) => {
      const ry = lidDepth(w, h);
      return { top: ry * 2 + warehouseBand(h) * 2, bottom: ry, left: 0, right: 0 };
    }
  },
  // Systems
  {
    id: "external-system",
    name: "External system",
    category: "Systems",
    description: "A system outside yours that yours depends on: a SaaS API, a partner, another company.",
    takesIcon: true,
    icon: "globe",
    iconTile: tileBox,
    tone: "external",
    size: { width: 170, height: 80 },
    keywords: "external system saas third-party partner api vendor",
    paths: (w, h) => ({ body: roundRect(0, 0, w, h, boxCorner(h)), details: [] }),
    insets: () => ({ top: 4, right: 4, bottom: 4, left: 4 })
  },
  {
    id: "person",
    name: "Person",
    category: "Systems",
    description: "Someone who uses the system: a customer, an operator, an admin.",
    tone: "client",
    size: { width: 110, height: 120 },
    keywords: "person user actor customer human operator admin",
    paths: (w, h) => {
      const r = clamp(Math.min(w * 0.17, h * 0.17), 6, 24);
      const top = r * 2 + 4;
      const s = Math.min(w * 0.3, (h - top) * 0.55);
      const b = Math.min(12, (h - top) * 0.2);
      const c = (k, x, y) => `A ${f(k)} ${f(k)} 0 0 1 ${f(x)} ${f(y)}`;
      const head = circle(w / 2, r + 1, r);
      return {
        body: `${head} M ${f(s)} ${f(top)} L ${f(w - s)} ${f(top)} ${c(s, w, top + s)} L ${f(w)} ${f(h - b)} ${c(b, w - b, h)} L ${f(b)} ${f(h)} ${c(b, 0, h - b)} L 0 ${f(top + s)} ${c(s, s, top)} Z`,
        solid: [head],
        details: []
      };
    },
    insets: (w, h) => ({
      ...NO_INSETS2,
      top: clamp(Math.min(w * 0.17, h * 0.17), 6, 24) * 2 + 4
    })
  },
  {
    id: "web-client",
    name: "Web app",
    category: "Systems",
    description: "An app running in the browser (a single-page app, a website).",
    tone: "client",
    size: { width: 170, height: 110 },
    keywords: "web app browser frontend spa website react vue angular client",
    paths: (w, h) => {
      const bar = clamp(h * 0.18, 10, 18);
      const dot = bar * 0.14;
      const r = Math.min(12, h * 0.12);
      const at = [0.7, 1.2, 1.7].map((k) => bar * k);
      return {
        body: roundRect(0, 0, w, h, r),
        solid: [topBand(w, bar, r)],
        // Its buttons and its address
        spots: [
          ...at.map((x) => circle(x, bar / 2, dot)),
          ...w > bar * 5 ? [roundRect(bar * 2.4, bar * 0.3, w - bar * 3, bar * 0.4, bar * 0.2)] : []
        ],
        details: []
      };
    },
    insets: (_w, h) => ({ ...NO_INSETS2, top: clamp(h * 0.18, 10, 18) })
  },
  {
    id: "mobile-client",
    name: "Mobile app",
    category: "Systems",
    description: "An app on a phone or tablet (iOS, Android).",
    tone: "client",
    size: { width: 96, height: 160 },
    keywords: "mobile app ios android phone tablet react-native flutter client",
    paths: (w, h) => {
      const thick = clamp(h * 0.03, 2.5, 5);
      return {
        body: roundRect(0, 0, w, h, Math.min(w * 0.2, 20)),
        // Its camera, and the bar to swipe home
        solid: [
          roundRect(w * 0.36, h * 0.035, w * 0.28, thick * 1.3, thick),
          roundRect(w * 0.33, h * 0.965 - thick * 0.8, w * 0.34, thick * 0.8, thick)
        ],
        details: []
      };
    },
    insets: (_w, h) => ({ top: h * 0.09, bottom: h * 0.09, left: 4, right: 4 })
  },
  {
    id: "function",
    name: "Function",
    category: "Systems",
    description: "Code that runs on demand, per request or event (Lambda, Cloud Functions).",
    icon: "lambda",
    // Clear of the slanted side
    iconTile: (w, h) => {
      const size = clamp(Math.min(h * 0.44, w * 0.2), 14, 36);
      const k = Math.min(h * 0.3, w * 0.15);
      return { x: k * (size / h) + clamp(h * 0.1, 4, 8), y: (h - size) / 2, size };
    },
    tone: "compute",
    size: { width: 180, height: 70 },
    keywords: "function serverless lambda faas cloud functions handler",
    paths: (w, h) => {
      const k = Math.min(h * 0.3, w * 0.15);
      return {
        body: roundPoly(
          [
            [k, 0],
            [w - k, 0],
            [w, h / 2],
            [w - k, h],
            [k, h],
            [0, h / 2]
          ],
          Math.min(10, h * 0.14)
        ),
        details: []
      };
    },
    insets: (w, h) => {
      const k = Math.min(h * 0.3, w * 0.15);
      return { ...NO_INSETS2, left: k * 0.8, right: k * 0.8 };
    }
  },
  {
    id: "scheduled-job",
    name: "Scheduled job",
    category: "Systems",
    description: "Work that runs on a schedule (cron jobs, nightly batches).",
    tone: "compute",
    size: { width: 190, height: 70 },
    keywords: "scheduled job cron batch nightly timer periodic",
    ...glyphShape(GLYPHS.clock)
  }
];
var PATTERN_TONES = {
  messaging: { strokeColor: "#f08c00", backgroundColor: "#fff4e6" },
  data: { strokeColor: "#1971c2", backgroundColor: "#e7f5ff" },
  compute: { strokeColor: "#2f9e44", backgroundColor: "#ebfbee" },
  client: { strokeColor: "#7048e8", backgroundColor: "#f3f0ff" },
  external: { strokeColor: "#868e96", backgroundColor: "#f8f9fa" },
  failure: { strokeColor: "#e03131", backgroundColor: "#fff5f5" },
  system: { strokeColor: "#0c8599", backgroundColor: "#f3fbfc" },
  note: { strokeColor: "#1e1e1e", backgroundColor: "#ffec99" }
};
var KIND_TONE = {
  service: "compute",
  datastore: "data",
  queue: "messaging",
  external: "external",
  person: "client"
};
var TYPE_TONE = {
  cylinder: "data",
  queue: "messaging",
  portal: "system"
};
var TONE_OUTLINE = 1.5;
function patternColors(look) {
  const tone = stencilById(look.stencil)?.tone ?? TYPE_TONE[look.type ?? ""] ?? (look.kind ? KIND_TONE[look.kind] : void 0);
  return tone ? PATTERN_TONES[tone] : null;
}
var noteFold = (w, h) => clamp(Math.min(w, h) * 0.12, 6, 28);
var STICKY_NOTE = {
  id: "sticky-note",
  name: "Sticky note",
  description: "Words beside the diagram: an idea, a question, a decision.",
  tone: "note",
  size: { width: 160, height: 160 },
  keywords: "sticky note post-it postit comment idea",
  paths: (w, h) => {
    const c = noteFold(w, h);
    return {
      body: poly(
        [
          [0, 0],
          [w, 0],
          [w, h - c],
          [w - c, h],
          [0, h]
        ],
        true
      ),
      details: [],
      shade: [
        poly(
          [
            [w, h - c],
            [w - c, h - c],
            [w - c, h]
          ],
          true
        )
      ]
    };
  },
  insets: () => NO_INSETS2
};
var BY_ID = new Map(
  [...STENCILS, ...SHAPES, STICKY_NOTE].map((s) => [s.id, s])
);
var MAX_CORNERS = 200;
var OUTLINE = "outline:";
var outlines = /* @__PURE__ */ new Map();
function cornersIn(id) {
  if (id.length > MAX_CORNERS * 16) return null;
  const corners = id.slice(OUTLINE.length).split(" ").map((corner) => corner.split(",").map(Number));
  const fine = corners.every(
    (corner) => corner.length === 2 && corner.every((v) => v >= -1e-3 && v <= 1.001)
  );
  return fine && corners.length >= 3 && corners.length <= MAX_CORNERS ? corners : null;
}
function ownOutline(id) {
  let shape2 = outlines.get(id);
  if (shape2 === void 0) {
    const corners = cornersIn(id);
    shape2 = corners && {
      id,
      name: "Shape",
      description: "A shape from another tool.",
      size: { width: 160, height: 80 },
      keywords: "",
      paths: (w, h) => ({
        body: poly(
          corners.map(([x, y]) => [x * w, y * h]),
          true
        ),
        details: []
      }),
      insets: () => NO_INSETS2,
      takesIcon: true
    };
    if (outlines.size > 500) outlines.clear();
    outlines.set(id, shape2);
  }
  return shape2;
}
function stencilById(id) {
  if (typeof id !== "string") return null;
  return BY_ID.get(id) ?? (id.startsWith(OUTLINE) ? ownOutline(id) : null);
}
function pathPolygons(d, stepsPerArc = 10) {
  const t = d.trim().split(/\s+/);
  const out = [];
  let poly2 = [];
  let x = 0;
  let y = 0;
  for (let i = 0; i < t.length; ) {
    const cmd = t[i++];
    if (cmd === "M") {
      if (poly2.length > 1) out.push(poly2);
      x = Number(t[i++]);
      y = Number(t[i++]);
      poly2 = [[x, y]];
    } else if (cmd === "L") {
      x = Number(t[i++]);
      y = Number(t[i++]);
      poly2.push([x, y]);
    } else if (cmd === "A") {
      const rx = Math.abs(Number(t[i++]));
      const ry = Math.abs(Number(t[i++]));
      i++;
      const large = t[i++] === "1";
      const sweep = t[i++] === "1";
      const x2 = Number(t[i++]);
      const y2 = Number(t[i++]);
      poly2.push(...arcPoints(x, y, rx, ry, large, sweep, x2, y2, stepsPerArc));
      x = x2;
      y = y2;
    } else if (cmd === "Z") {
      continue;
    } else {
      throw new Error(`Unexpected path command "${cmd}"`);
    }
  }
  if (poly2.length > 1) out.push(poly2);
  return out;
}
function arcPoints(x1, y1, rx, ry, large, sweep, x2, y2, steps) {
  if (rx === 0 || ry === 0 || x1 === x2 && y1 === y2) return [[x2, y2]];
  const dx = (x1 - x2) / 2;
  const dy = (y1 - y2) / 2;
  const lambda = dx * dx / (rx * rx) + dy * dy / (ry * ry);
  if (lambda > 1) {
    rx *= Math.sqrt(lambda);
    ry *= Math.sqrt(lambda);
  }
  const num = rx * rx * ry * ry - rx * rx * dy * dy - ry * ry * dx * dx;
  const den = rx * rx * dy * dy + ry * ry * dx * dx;
  const coef = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, num / den));
  const cxp = coef * rx * dy / ry;
  const cyp = -coef * ry * dx / rx;
  const cx = cxp + (x1 + x2) / 2;
  const cy = cyp + (y1 + y2) / 2;
  const angle = (ux, uy, vx, vy) => Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
  const start = angle(1, 0, (dx - cxp) / rx, (dy - cyp) / ry);
  let delta = angle((dx - cxp) / rx, (dy - cyp) / ry, (-dx - cxp) / rx, (-dy - cyp) / ry);
  if (!sweep && delta > 0) delta -= 2 * Math.PI;
  if (sweep && delta < 0) delta += 2 * Math.PI;
  const n = Math.max(2, Math.ceil(steps * Math.abs(delta) / Math.PI));
  const pts = [];
  for (let k = 1; k <= n; k++) {
    const a = start + delta * k / n;
    pts.push([cx + rx * Math.cos(a), cy + ry * Math.sin(a)]);
  }
  pts[pts.length - 1] = [x2, y2];
  return pts;
}
var silhouettes = /* @__PURE__ */ new Map();
function stencilOutline(id, w, h) {
  const def = stencilById(id);
  if (!def || !(w > 0) || !(h > 0)) return null;
  const key = `${def.id}:${w}:${h}`;
  let polys = silhouettes.get(key);
  if (!polys) {
    polys = pathPolygons(def.outline?.(w, h) ?? def.paths(w, h).body);
    if (silhouettes.size > 500) silhouettes.clear();
    silhouettes.set(key, polys);
  }
  return polys;
}
function outlineExit(polys, cx, cy, tx, ty) {
  const dx = tx - cx;
  const dy = ty - cy;
  if (dx === 0 && dy === 0) return null;
  let best = -1;
  for (const poly2 of polys) {
    for (let i = 0; i < poly2.length; i++) {
      const [ax, ay] = poly2[i];
      const [bx, by] = poly2[(i + 1) % poly2.length];
      const ex = bx - ax;
      const ey = by - ay;
      const den = dx * ey - dy * ex;
      if (Math.abs(den) < 1e-9) continue;
      const t = ((ax - cx) * ey - (ay - cy) * ex) / den;
      const u = ((ax - cx) * dy - (ay - cy) * dx) / den;
      if (t > 0 && u >= 0 && u <= 1 && t > best) best = t;
    }
  }
  return best > 0 ? [cx + dx * best, cy + dy * best] : null;
}
function pointInOutline(polys, x, y, tolerance = 0) {
  for (const poly2 of polys) {
    let inside = false;
    for (let i = 0, j = poly2.length - 1; i < poly2.length; j = i++) {
      const [xi, yi] = poly2[i];
      const [xj, yj] = poly2[j];
      if (yi > y !== yj > y && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
    }
    if (inside) return true;
  }
  if (tolerance <= 0) return false;
  for (const poly2 of polys) {
    for (let i = 0; i < poly2.length; i++) {
      const [ax, ay] = poly2[i];
      const [bx, by] = poly2[(i + 1) % poly2.length];
      const ex = bx - ax;
      const ey = by - ay;
      const len2 = ex * ex + ey * ey || 1;
      const u = Math.max(0, Math.min(1, ((x - ax) * ex + (y - ay) * ey) / len2));
      if (Math.hypot(x - (ax + u * ex), y - (ay + u * ey)) <= tolerance) return true;
    }
  }
  return false;
}
function stencilInsets(id, w, h) {
  return stencilById(id)?.insets(Math.abs(w), Math.abs(h)) ?? NO_INSETS2;
}

// ../export/src/portalCard.ts
var SHEET = 5;
var CORNER = 12;
var LINE = 18;
var FONT2 = 12;
function portalCard(el, repository = false) {
  const { pad, icon } = PORTAL_TITLE;
  const { bar } = PORTAL_TITLE[el.portalStyle] ?? PORTAL_TITLE.card;
  const w = el.width;
  const badge = bar === null;
  const stacked = !badge && el.height >= bar + SHEET && w >= 48;
  const h = stacked ? el.height - SHEET : el.height;
  const corner = clamp(Math.min(w, h) / 2, 0, CORNER);
  const tile = portalTile(el);
  const at = { x: w - pad - icon / 2, y: (bar ?? h) / 2 };
  const c = 4;
  const x = tile ? tile.x + tile.size + pad : pad;
  const inside = (bar ?? 0) - 1;
  const says = repository && !badge && h - inside >= LINE;
  const top = inside + (says ? LINE : 0);
  const room = h - top - pad + 2;
  return {
    under: stacked ? roundRect(9, h - corner, w - 18, corner + SHEET, corner * 0.75) : null,
    body: roundRect(0, 0, w, h, corner),
    tile,
    name: { x, y: at.y, width: Math.max(1, w - x - pad * 2 - icon) },
    repository: says ? inside + LINE / 2 : null,
    chevron: `M ${f(at.x - c / 2)} ${f(at.y - c)} L ${f(at.x + c / 2)} ${f(at.y)} L ${f(at.x - c / 2)} ${f(at.y + c)}`,
    list: !badge && room >= LINE ? {
      x,
      y: top,
      width: w - x - pad,
      line: LINE,
      fontSize: FONT2,
      fits: Math.floor(room / LINE)
    } : null,
    picture: !badge && room > pad ? { x: pad, y: top + 1, width: w - pad * 2, height: h - top - 1 - pad } : null
  };
}

// ../export/src/library.ts
function iconById(id) {
  if (typeof id !== "string" || !Object.prototype.hasOwnProperty.call(ICONS, id)) return null;
  return ICONS[id];
}
function iconOf(el) {
  if (iconById(el.icon)) return el.icon;
  return el.type === "rectangle" && stencilById(el.stencil)?.icon || null;
}
function sideTile(el) {
  const w = Math.abs(el.width);
  const h = Math.abs(el.height);
  if (el.type !== "rectangle" || w < 72 || h < 28) return null;
  const stencil = stencilById(el.stencil);
  return stencil ? stencil.iconTile?.(w, h) ?? null : tileBox(w, h);
}
var LABEL_PADDING = 10;
function labelShare(type) {
  if (type === "ellipse") return Math.SQRT1_2;
  if (type === "diamond" || type === "triangle") return 0.5;
  return 1;
}
var labelPadding = (type) => labelShare(type) === 1 ? LABEL_PADDING : LABEL_PADDING / 2;
var PADDED = { across: 0.1, down: 0.16 };
function labelInsets(type, width2, height, stencil) {
  const w = Math.abs(width2);
  const h = Math.abs(height);
  if (type === "rectangle" && stencil) return stencilInsets(stencil, w, h);
  if (type === "cylinder") {
    const { ry } = cylinderPaths(w, h);
    return { top: ry * 2, right: 0, bottom: ry, left: 0 };
  }
  if (type === "queue") {
    const { rx } = queuePaths(w, h);
    return { top: 0, right: rx * 2, bottom: 0, left: rx };
  }
  return { top: 0, right: 0, bottom: 0, left: 0 };
}
function labelRoom(shape2) {
  const { type, width: width2, height } = shape2;
  const k = labelShare(type);
  const caps = labelInsets(type, width2, height, shape2.stencil);
  const above = height * (1 - k) * (type === "triangle" ? 1 : 0.5);
  const wide = Math.max(0, width2 * k - caps.left - caps.right);
  const high = Math.max(0, height * k - caps.top - caps.bottom);
  const padX = Math.min(labelPadding(type), wide * PADDED.across);
  const padY = Math.min(labelPadding(type), high * PADDED.down);
  const room = { width: Math.max(12, wide - padX * 2), height: Math.max(12, high - padY * 2) };
  return {
    // (In the middle of what there is, however little)
    x: shape2.x + width2 * (1 - k) / 2 + caps.left + (wide - room.width) / 2,
    y: shape2.y + above + caps.top + (high - room.height) / 2,
    ...room
  };
}
var INSIDE = /* @__PURE__ */ new Set(["portal", "frame", "table", "arrow", "line", "freedraw", "text"]);
function labelSideOf(shape2) {
  const { labelSide: side, type } = shape2;
  if (side !== "top" && side !== "right" && side !== "bottom" && side !== "left") return null;
  return INSIDE.has(type) || type === "rectangle" && shape2.stencil === "sticky-note" ? null : side;
}
function roomBesideIcon(shape2) {
  const tile = iconOf(shape2) && !labelSideOf(shape2) ? sideTile(shape2) : null;
  if (!tile) return null;
  const room = labelRoom(shape2);
  const left = Math.max(room.x, shape2.x + tile.x + tile.size + 2 + LABEL_PADDING);
  const width2 = room.x + room.width - left;
  return width2 >= 48 ? { ...room, x: left, width: width2 } : null;
}
function iconRoom(shape2) {
  const beside = roomBesideIcon(shape2);
  return beside ? labelRoom(shape2).width - beside.width : 0;
}
function cylinderPaths(w, h) {
  const ry = Math.max(2, Math.min(h * 0.12, w * 0.25, 18));
  const rx = w / 2;
  const body = `M 0 ${ry} L 0 ${h - ry} A ${rx} ${ry} 0 0 0 ${w} ${h - ry} L ${w} ${ry} A ${rx} ${ry} 0 0 0 0 ${ry} Z`;
  const lid = `M 0 ${ry} A ${rx} ${ry} 0 1 0 ${w} ${ry} A ${rx} ${ry} 0 1 0 0 ${ry} Z`;
  return { body, lid, ry };
}
function queuePaths(w, h) {
  const rx = Math.max(2, Math.min(w * 0.12, h * 0.25, 18));
  const ry = h / 2;
  const body = `M ${rx} 0 L ${w - rx} 0 A ${rx} ${ry} 0 0 1 ${w - rx} ${h} L ${rx} ${h} A ${rx} ${ry} 0 0 1 ${rx} 0 Z`;
  const cap = `M ${w - 2 * rx} ${ry} A ${rx} ${ry} 0 1 0 ${w} ${ry} A ${rx} ${ry} 0 1 0 ${w - 2 * rx} ${ry} Z`;
  return { body, cap, rx };
}
var ROWS = {
  generic: [
    // Not "api": too common in names ("Anthropic API") to mean a generic service
    ["Service", "rectangle", "server", "service", "backend microservice"],
    [
      "Web app",
      "rectangle",
      "app-window",
      "service",
      "frontend web spa react next vue angular svelte"
    ],
    ["Mobile app", "rectangle", "smartphone", "service", "ios android react-native flutter"],
    ["Browser", "rectangle", "monitor", "person", "client desktop"],
    ["User", "rectangle", "user", "person", "customer person actor"],
    ["Users", "rectangle", "users", "person", "customers team people"],
    [
      "Database",
      "cylinder",
      "database",
      "datastore",
      "postgres postgresql mysql mariadb sql sqlite mongodb mongo mssql oracle cockroachdb neon supabase planetscale"
    ],
    ["Cache", "cylinder", "memory-stick", "datastore", "redis memcached valkey keydb dragonfly"],
    [
      "Search index",
      "cylinder",
      "search",
      "datastore",
      "elasticsearch opensearch meilisearch typesense solr algolia"
    ],
    [
      "Data warehouse",
      "cylinder",
      "warehouse",
      "datastore",
      "snowflake bigquery redshift clickhouse databricks"
    ],
    ["Object storage", "rectangle", "archive", "datastore", "s3 gcs blob minio r2 bucket storage"],
    ["Queue", "queue", "list-ordered", "queue", "rabbitmq amqp sqs celery bullmq sidekiq activemq"],
    ["Topic", "rectangle", "radio", "queue", "sns pubsub pub-sub nats broadcast fan-out"],
    ["Event stream", "queue", "radio", "queue", "kafka kinesis pulsar redpanda event-hubs"],
    ["Function", "rectangle", "zap", "service", "lambda serverless faas"],
    ["Worker", "rectangle", "cog", "service", "job background consumer"],
    ["Scheduler", "rectangle", "calendar-clock", "service", "cron scheduled"],
    ["Load balancer", "rectangle", "split", "service", "nginx haproxy envoy traefik"],
    ["CDN", "rectangle", "globe", "external", "cloudflare fastly akamai"],
    ["API gateway", "rectangle", "arrow-right-left", "service", "kong apigee tyk"],
    [
      "Identity provider",
      "rectangle",
      "fingerprint",
      "external",
      "auth0 okta keycloak clerk sso oidc auth"
    ],
    ["Payments", "rectangle", "credit-card", "external", "stripe paypal braintree adyen"],
    ["Email", "rectangle", "mail", "external", "sendgrid mailgun postmark resend smtp"],
    ["Notifications", "rectangle", "bell", "external", "twilio sms push onesignal pusher"],
    [
      "Monitoring",
      "rectangle",
      "activity",
      "external",
      "datadog sentry prometheus grafana newrelic opentelemetry"
    ],
    ["Analytics", "rectangle", "chart-column", "external", "segment mixpanel amplitude posthog"],
    [
      "AI model",
      "rectangle",
      "brain-circuit",
      "external",
      "openai anthropic claude gemini llm huggingface"
    ],
    ["AI agent", "rectangle", "bot", "service", "agent assistant"],
    ["Secrets", "rectangle", "key", "datastore", "vault secrets"],
    ["Container", "rectangle", "container", "service", "docker"],
    ["Webhook", "rectangle", "webhook", "external", "callback"]
  ],
  aws: [
    ["EC2", "rectangle", "server", "service", "instance vm"],
    ["Lambda", "rectangle", "zap", "service", "function serverless"],
    ["ECS", "rectangle", "container", "service", "container fargate"],
    ["EKS", "rectangle", "boxes", "system", "kubernetes cluster"],
    ["S3", "rectangle", "archive", "datastore", "bucket object storage"],
    ["RDS", "cylinder", "database", "datastore", "postgres mysql database"],
    ["Aurora", "cylinder", "database", "datastore", "database"],
    ["DynamoDB", "cylinder", "database", "datastore", "nosql database"],
    ["ElastiCache", "cylinder", "memory-stick", "datastore", "redis memcached cache"],
    ["SQS", "queue", "list-ordered", "queue", "queue"],
    ["SNS", "rectangle", "radio", "queue", "topic pubsub notifications"],
    ["EventBridge", "rectangle", "share-2", "queue", "events bus"],
    ["Kinesis", "queue", "radio", "queue", "stream"],
    ["API Gateway", "rectangle", "arrow-right-left", "service", "api"],
    ["CloudFront", "rectangle", "globe", "service", "cdn"],
    ["Load Balancer", "rectangle", "split", "service", "elb alb nlb"],
    ["Route 53", "rectangle", "earth", "service", "dns"],
    ["Cognito", "rectangle", "fingerprint", "service", "auth identity"],
    ["Step Functions", "rectangle", "workflow", "service", "workflow orchestration"],
    ["CloudWatch", "rectangle", "activity", "service", "monitoring logs"],
    ["Redshift", "cylinder", "warehouse", "datastore", "warehouse"],
    ["Secrets Manager", "rectangle", "key", "datastore", "secrets"],
    ["SES", "rectangle", "mail", "service", "email"],
    ["Bedrock", "rectangle", "brain-circuit", "service", "ai llm model"]
  ],
  gcp: [
    ["Compute Engine", "rectangle", "server", "service", "vm instance"],
    ["Cloud Run", "rectangle", "container", "service", "container serverless"],
    ["Cloud Functions", "rectangle", "zap", "service", "function serverless"],
    ["GKE", "rectangle", "boxes", "system", "kubernetes cluster"],
    ["App Engine", "rectangle", "app-window", "service", "app"],
    ["Cloud Storage", "rectangle", "archive", "datastore", "gcs bucket object storage"],
    ["Cloud SQL", "cylinder", "database", "datastore", "postgres mysql database"],
    ["Firestore", "cylinder", "database", "datastore", "nosql database firebase"],
    ["Spanner", "cylinder", "database", "datastore", "database"],
    ["Bigtable", "cylinder", "database", "datastore", "database"],
    ["Memorystore", "cylinder", "memory-stick", "datastore", "redis cache"],
    ["BigQuery", "cylinder", "warehouse", "datastore", "warehouse analytics"],
    ["Pub/Sub", "queue", "radio", "queue", "pubsub topic stream"],
    ["Cloud Tasks", "queue", "list-ordered", "queue", "queue tasks"],
    ["Load Balancing", "rectangle", "split", "service", "load balancer"],
    ["Cloud CDN", "rectangle", "globe", "service", "cdn"],
    ["API Gateway", "rectangle", "arrow-right-left", "service", "api"],
    ["Cloud Scheduler", "rectangle", "calendar-clock", "service", "cron"],
    ["Vertex AI", "rectangle", "brain-circuit", "service", "ai ml gemini"],
    ["Secret Manager", "rectangle", "key", "datastore", "secrets"],
    ["Identity Platform", "rectangle", "fingerprint", "service", "auth identity"]
  ],
  azure: [
    ["Virtual Machines", "rectangle", "server", "service", "vm"],
    ["App Service", "rectangle", "app-window", "service", "web app"],
    ["Functions", "rectangle", "zap", "service", "function serverless"],
    ["AKS", "rectangle", "boxes", "system", "kubernetes cluster"],
    ["Container Apps", "rectangle", "container", "service", "container"],
    ["Blob Storage", "rectangle", "archive", "datastore", "blob object storage"],
    ["SQL Database", "cylinder", "database", "datastore", "sql server database"],
    ["Cosmos DB", "cylinder", "database", "datastore", "nosql database"],
    ["Cache for Redis", "cylinder", "memory-stick", "datastore", "redis cache"],
    ["Service Bus", "queue", "list-ordered", "queue", "queue"],
    ["Event Hubs", "queue", "radio", "queue", "stream events"],
    ["Event Grid", "rectangle", "share-2", "queue", "events"],
    ["API Management", "rectangle", "arrow-right-left", "service", "api gateway"],
    ["Front Door", "rectangle", "globe", "service", "cdn"],
    ["Application Gateway", "rectangle", "split", "service", "load balancer"],
    ["Entra ID", "rectangle", "fingerprint", "service", "active directory identity auth"],
    ["Key Vault", "rectangle", "key", "datastore", "secrets"],
    ["Monitor", "rectangle", "activity", "service", "monitoring"],
    ["OpenAI", "rectangle", "brain-circuit", "service", "ai llm"],
    ["Synapse", "cylinder", "warehouse", "datastore", "warehouse analytics"]
  ],
  kubernetes: [
    ["Cluster", "rectangle", "boxes", "system", "k8s"],
    ["Node", "rectangle", "server", "service", "machine"],
    ["Namespace", "rectangle", "folder", "system", ""],
    ["Pod", "rectangle", "box", "service", ""],
    ["Deployment", "rectangle", "layers", "service", "replicaset"],
    ["StatefulSet", "rectangle", "layers", "service", ""],
    ["DaemonSet", "rectangle", "layers", "service", ""],
    ["Service", "rectangle", "network", "service", "svc"],
    ["Ingress", "rectangle", "split", "service", "gateway"],
    ["ConfigMap", "rectangle", "file-text", "datastore", "config"],
    ["Secret", "rectangle", "key", "datastore", "secrets"],
    ["Persistent Volume", "cylinder", "hard-drive", "datastore", "pv pvc volume storage"],
    ["Job", "rectangle", "cog", "service", ""],
    ["CronJob", "rectangle", "calendar-clock", "service", "cron"],
    ["Autoscaler", "rectangle", "gauge", "service", "hpa"]
  ]
};
var slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
var STENCIL_OF = {
  "generic:Web app": "web-client",
  "generic:Mobile app": "mobile-client",
  "generic:Browser": "web-client",
  "generic:User": "person",
  "generic:Users": "person",
  "generic:Cache": "cache",
  "generic:Search index": "search-index",
  "generic:Data warehouse": "warehouse",
  "generic:Object storage": "object-store",
  "generic:Topic": "topic",
  "generic:Event stream": "event-log",
  "generic:Function": "function",
  "generic:Scheduler": "scheduled-job",
  "generic:API gateway": "gateway",
  "generic:CDN": "external-system",
  "generic:Identity provider": "external-system",
  "generic:Payments": "external-system",
  "generic:Email": "external-system",
  "generic:Notifications": "external-system",
  "generic:Monitoring": "external-system",
  "generic:Analytics": "external-system",
  "generic:AI model": "external-system",
  "aws:Lambda": "function",
  "aws:S3": "object-store",
  "aws:ElastiCache": "cache",
  "aws:SNS": "topic",
  "aws:EventBridge": "message-bus",
  "aws:Kinesis": "event-log",
  "aws:API Gateway": "gateway",
  "aws:Redshift": "warehouse",
  "gcp:Cloud Functions": "function",
  "gcp:Cloud Storage": "object-store",
  "gcp:Memorystore": "cache",
  "gcp:BigQuery": "warehouse",
  "gcp:Pub/Sub": "topic",
  "gcp:API Gateway": "gateway",
  "gcp:Cloud Scheduler": "scheduled-job",
  "azure:Functions": "function",
  "azure:Blob Storage": "object-store",
  "azure:Cache for Redis": "cache",
  "azure:Event Hubs": "event-log",
  "azure:Event Grid": "message-bus",
  "azure:API Management": "gateway",
  "azure:Synapse": "warehouse",
  "kubernetes:CronJob": "scheduled-job"
};
var CATALOG = Object.keys(ROWS).flatMap(
  (provider) => ROWS[provider].map(([name, shape2, icon, kind, keywords]) => {
    const stencil = STENCIL_OF[`${provider}:${name}`];
    return {
      id: `${provider}-${slug(name)}`,
      provider,
      name,
      shape: stencil ? "rectangle" : shape2,
      ...stencil ? { stencil } : {},
      icon,
      kind,
      keywords: (keywords ?? "").split(/\s+/).filter(Boolean)
    };
  })
);

// ../export/src/shapeOutline.ts
var ELLIPSE_STEPS = 96;
function cornerArc(cx, cy, r, from) {
  return Array.from({ length: 7 }, (_, i) => {
    const t = from + i / 6 * (Math.PI / 2);
    return [cx + r * Math.cos(t), cy + r * Math.sin(t)];
  });
}
function drawnOutline(el) {
  const { width: w, height: h } = el;
  if (!(w > 0) || !(h > 0)) return null;
  switch (el.type) {
    case "rectangle":
      return stencilOutline(el.stencil, w, h);
    case "triangle":
      return [
        [
          [w / 2, 0],
          [w, h],
          [0, h]
        ]
      ];
    case "cylinder":
      return pathPolygons(cylinderPaths(w, h).body);
    case "queue":
      return pathPolygons(queuePaths(w, h).body);
    default:
      return null;
  }
}
function isBoxShaped(el) {
  return el.type !== "ellipse" && el.type !== "diamond" && !drawnOutline(el);
}
function outlineOf(el) {
  const { x, y, width: w, height: h } = el;
  const drawn = drawnOutline(el);
  if (drawn) return drawn.map((poly2) => poly2.map(([px, py]) => [x + px, y + py]));
  if (el.type === "ellipse") {
    return [
      Array.from({ length: ELLIPSE_STEPS }, (_, i) => {
        const t = i / ELLIPSE_STEPS * Math.PI * 2;
        return [x + w / 2 * (1 + Math.cos(t)), y + h / 2 * (1 + Math.sin(t))];
      })
    ];
  }
  if (el.type === "diamond") {
    return [
      [
        [x + w / 2, y],
        [x + w, y + h / 2],
        [x + w / 2, y + h],
        [x, y + h / 2]
      ]
    ];
  }
  const rounded = el.type === "rectangle" ? el.roundness ?? 0 : 0;
  const r = Math.min(rounded, w / 2, h / 2);
  if (r > 0) {
    return [
      [
        ...cornerArc(x + r, y + r, r, Math.PI),
        ...cornerArc(x + w - r, y + r, r, -Math.PI / 2),
        ...cornerArc(x + w - r, y + h - r, r, 0),
        ...cornerArc(x + r, y + h - r, r, Math.PI / 2)
      ]
    ];
  }
  return [
    [
      [x, y],
      [x + w, y],
      [x + w, y + h],
      [x, y + h]
    ]
  ];
}
function drawnExit(element, toX, toY, gap) {
  const polys = drawnOutline(element);
  if (!polys) return null;
  const { x, y, width: width2, height } = element;
  const hit = outlineExit(polys, width2 / 2, height / 2, toX - x, toY - y);
  if (!hit) return null;
  const dx = toX - (x + width2 / 2);
  const dy = toY - (y + height / 2);
  const len = Math.hypot(dx, dy) || 1;
  return { x: x + hit[0] + dx / len * gap, y: y + hit[1] + dy / len * gap };
}
function nearestOnOutline(polys, x, y) {
  let best = null;
  for (const poly2 of polys) {
    for (let i = 0; i < poly2.length; i++) {
      const [ax, ay] = poly2[i];
      const [bx, by] = poly2[(i + 1) % poly2.length];
      const ex = bx - ax;
      const ey = by - ay;
      const len2 = ex * ex + ey * ey;
      const t = len2 ? Math.max(0, Math.min(1, ((x - ax) * ex + (y - ay) * ey) / len2)) : 0;
      const px = ax + ex * t;
      const py = ay + ey * t;
      const distance = Math.hypot(x - px, y - py);
      if (!best || distance < best.distance) best = { x: px, y: py, distance };
    }
  }
  return best;
}
var DOTS = [
  [0.5, 0],
  [1, 0.5],
  [0.5, 1],
  [0, 0.5]
];
function isDotAnchor(anchor) {
  return DOTS.some(([x, y]) => x === anchor[0] && y === anchor[1]);
}
var SAME = 1e-6;
function anchorOnOutline(element, anchor, gap) {
  const [bx, by] = anchorPoint(element, anchor, 0);
  const at = ([x, y]) => ({ x, y });
  if (isDotAnchor(anchor)) {
    return drawnExit(element, bx, by, gap) ?? at(anchorPoint(element, anchor, gap));
  }
  const polys = outlineOf(element);
  const near = nearestOnOutline(polys, bx, by);
  if (!near) return at(anchorPoint(element, anchor, gap));
  const [nx, ny] = OUTWARD[anchorSide(anchor)];
  const along = nx ? anchor[0] : anchor[1];
  const aside = Math.abs(nx ? near.y - by : near.x - bx) > SAME;
  if (aside && (along === 0 || along === 1)) {
    const [x, y] = nx ? [element.x + element.width / 2, by] : [bx, element.y + element.height / 2];
    const far = element.width + element.height;
    const hit = pointInOutline(polys, x, y) && outlineExit(polys, x, y, x + nx * far, y + ny * far);
    if (hit) return nx ? { x: hit[0] + nx * gap, y: by } : { x: bx, y: hit[1] + ny * gap };
  }
  return { x: near.x + nx * gap, y: near.y + ny * gap };
}

// ../export/src/rightAngle.ts
function trackEnd(box, track, facing, other) {
  if (!track || !box.table) return { side: facing };
  const before = track.axis === "row" ? other.x + other.width / 2 < box.x + box.width / 2 : other.y + other.height / 2 < box.y + box.height / 2;
  const [low, high] = track.axis === "row" ? ["left", "right"] : ["top", "bottom"];
  const side = isSideOf(track, facing) ? facing : before ? low : high;
  const anchor = trackAnchor(box.table, track, side);
  return anchor ? { side, anchor } : { side: facing };
}
var OPPOSITE2 = {
  left: "right",
  right: "left",
  top: "bottom",
  bottom: "top"
};
var ROOM = 40;
var EDGE = 10;
var LOOP_SIDES = ["bottom", "top", "right", "left"];
var LOOP = 70;
var SPREAD = 30;
var BETWEEN2 = 8;
var SMALL = 40;
var CORNER2 = 0.12;
var BESIDE3 = 18;
function apartFor(labels, across) {
  const last = labels.length - 1;
  const half = (k, isOutside) => {
    const label = labels[k];
    if (!label || isOutside) return 0;
    return ((across ? label.height : label.width) + BETWEEN2) / 2;
  };
  return labels.slice(1).map((_, k) => {
    const [before, after] = across ? [half(k, false), half(k + 1, false)] : [half(k, k === 0), half(k + 1, k + 1 === last)];
    return Math.max(SPREAD, before + after);
  });
}
var roomyFor = (labels) => labels.slice(1).map((label, k) => Math.max(SPREAD, ...[label, labels[k]].map((l) => l ? l.width / 2 : 0)));
function roomSideBySide(connectors, flow) {
  const across = flow === "LR" || flow === "RL";
  const between = /* @__PURE__ */ new Map();
  for (const c of connectors) {
    if (c.from === c.to) continue;
    const key = [c.from, c.to].sort().join("\0");
    between.set(key, [...between.get(key) ?? [], c]);
  }
  const room = /* @__PURE__ */ new Map();
  for (const all of between.values()) {
    if (all.length < 2 || !all.some((c) => c.label)) continue;
    const apart2 = apartFor(
      all.map((c) => c.label),
      across
    );
    const whole = apart2.reduce((sum, x) => sum + x, 0);
    const { from, to } = all[0];
    const others = {
      [from]: connectors.filter((c) => c.from === from && c.to !== to && c.to !== from).length,
      [to]: connectors.filter((c) => c.to === to && c.from !== from && c.from !== to).length
    };
    for (const id of [from, to]) {
      const long = Math.ceil((whole + others[id] * SPREAD) / (1 - 2 * CORNER2));
      room.set(id, Math.max(room.get(id) ?? 0, long));
    }
  }
  return room;
}
function rightAngleEnds(boxes, connectors, flow) {
  const byId = new Map(boxes.map((b) => [b.id, b]));
  const solid = boxes.filter((b) => !b.isOpen);
  const centre = (b) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 });
  const across = flow !== "TB" && flow !== "BT";
  const freeSide = (id, axis) => {
    const table = centre(byId.get(id));
    let after = 0;
    for (const { from, to } of connectors) {
      if (from === to || from !== id && to !== id) continue;
      const other = centre(byId.get(from === id ? to : from));
      after += Math.sign(axis === "row" ? other.x - table.x : other.y - table.y);
    }
    if (axis === "row") return after > 0 ? "left" : "right";
    return after > 0 ? "top" : "bottom";
  };
  const alongFlow = (a, b) => {
    if (!flow) return null;
    const [after, before] = across ? [b.x - (a.x + a.width), a.x - (b.x + b.width)] : [b.y - (a.y + a.height), a.y - (b.y + b.height)];
    if (after >= ROOM) return across ? ["right", "left"] : ["bottom", "top"];
    if (before >= ROOM) return across ? ["left", "right"] : ["top", "bottom"];
    return null;
  };
  const sides = connectors.map((c) => {
    const from = byId.get(c.from);
    const to = byId.get(c.to);
    const [leaving, arriving] = alongFlow(from, to) ?? openSides(from, to, solid);
    let start = trackEnd(from, c.fromTrack, leaving, to);
    let end = trackEnd(to, c.toTrack, arriving, from);
    const axis = c.fromTrack?.axis;
    if (axis && c.toTrack?.axis === axis && start.anchor && end.anchor) {
      const side = from === to ? freeSide(c.from, axis) : sideOfBoth(from, to, axis);
      if (side) {
        start = trackEnd(from, c.fromTrack, side, to);
        end = trackEnd(to, c.toTrack, side, from);
      }
    }
    return {
      fromSide: start.side,
      toSide: end.side,
      ...start.anchor && { startAnchor: start.anchor },
      ...end.anchor && { endAnchor: end.anchor }
    };
  });
  const anchorAt = (side, f2) => side === "top" ? [f2, 0] : side === "bottom" ? [f2, 1] : side === "left" ? [0, f2] : [1, f2];
  const drawnIn = ({ shape: shape2, x, y, width: width2, height }) => shape2 && { ...shape2, x, y, width: width2, height };
  const cornerOf = (box, side) => {
    const shape2 = drawnIn(box);
    if (!shape2 || isBoxShaped(shape2)) return CORNER2;
    const isThere = (f2) => {
      const { x, y } = anchorOnOutline(shape2, anchorAt(side, f2), 0);
      return getConnectionSide(x, y, box.x, box.y, box.width, box.height) === side;
    };
    return [CORNER2, 0.16, 0.2, 0.24].find((f2) => isThere(f2) && isThere(1 - f2)) ?? 0.28;
  };
  const pointOf = (index, end, result2) => {
    const box = byId.get(end === "start" ? connectors[index].from : connectors[index].to);
    const anchor = end === "start" ? result2.startAnchor : result2.endAnchor;
    const side = end === "start" ? result2.fromSide : result2.toSide;
    const shape2 = drawnIn(box);
    if (shape2) return anchorOnOutline(shape2, anchor ?? anchorAt(side, 0.5), 0);
    const [x, y] = anchor ? anchorPoint(box, anchor, 0) : sideMidpoint(box, side);
    return { x, y };
  };
  const isStraightOver = (r) => OPPOSITE2[r.fromSide] === r.toSide;
  const horizontal = (side) => side === "left" || side === "right";
  const joinedTo = /* @__PURE__ */ new Map();
  for (const { from, to } of connectors) {
    for (const id of /* @__PURE__ */ new Set([from, to])) joinedTo.set(id, (joinedTo.get(id) ?? 0) + 1);
  }
  const runOf = (index, result2) => {
    const turned = (p) => horizontal(result2.fromSide) ? p : { x: p.y, y: p.x };
    const a = turned(pointOf(index, "start", result2));
    const b = turned(pointOf(index, "end", result2));
    const { from, to } = connectors[index];
    const more = joinedTo.get(from) - joinedTo.get(to);
    const backwards = a.x > b.x;
    const [left, right] = backwards ? [b, a] : [a, b];
    return {
      ...{ left, right, backwards },
      ...more !== 0 && { by: more > 0 === backwards ? "left" : "right" }
    };
  };
  const turnedOver = (b) => ({
    ...b,
    x: b.y,
    y: b.x,
    width: b.height,
    height: b.width
  });
  const wayRound = (index, run2, way, others) => {
    const { from, to } = connectors[index];
    const [a, b] = [byId.get(from), byId.get(to)].map((x) => way === "y" ? x : turnedOver(x));
    const [left, right] = a.x <= b.x ? [a, b] : [b, a];
    return routeElbow([run2.left.x, run2.left.y], [run2.right.x, run2.right.y], left, right, others);
  };
  const passes = (of, before) => {
    const result2 = /* @__PURE__ */ new Map();
    if (!flow) return result2;
    for (const way of ["y", "x"]) {
      const all = way === "y" ? solid : solid.map(turnedOver);
      const levels = [];
      const blocked = [];
      connectors.forEach(({ from, to }, index) => {
        if (from === to || !isStraightOver(of[index])) return;
        if (horizontal(of[index].fromSide) !== (way === "y")) return;
        const run2 = runOf(index, of[index]);
        const others = all.filter((b) => b.id !== from && b.id !== to);
        const room = wayAcross(run2, others);
        if (!room) blocked.push({ index, run: run2, others });
        const { left, right } = run2;
        levels.push({ y: left.y, from: left.x, to: room?.[1] ?? left.x + ROOM });
        levels.push({ y: right.y, from: room?.[0] ?? right.x - ROOM, to: right.x });
      });
      const length = ({ run: { left, right } }) => right.x - left.x + Math.abs(right.y - left.y);
      for (const { index, run: run2, others } of blocked.sort((a, b) => length(a) - length(b))) {
        const pass = passFor(run2, others, levels, before?.get(index)) ?? passThrough(run2, others, levels, before?.get(index)) ?? passAlong(wayRound(index, run2, way, others), others, levels);
        if (!pass) continue;
        result2.set(index, pass);
        pass.heights.forEach((y, k) => {
          levels.push({ y, from: pass.rooms[k][0], to: pass.rooms[k + 1][1] });
        });
      }
    }
    return result2;
  };
  const planned = passes(sides);
  const goesAcross = (index, others) => wayAcross(
    runOf(index, sides[index]),
    horizontal(sides[index].fromSide) ? others : others.map(turnedOver)
  ) !== null;
  const isLoop2 = ({ from, to, fromTrack, toTrack }) => from === to && !(fromTrack && toTrack);
  const onSide = /* @__PURE__ */ new Map();
  const taken = /* @__PURE__ */ new Map();
  const take = (id, side) => taken.set(id, [...taken.get(id) ?? [], side]);
  connectors.forEach((c, index) => {
    if (isLoop2(c)) return;
    const from = byId.get(c.from);
    const to = byId.get(c.to);
    take(from.id, sides[index].fromSide);
    take(to.id, sides[index].toSide);
    const { fromSide, toSide, startAnchor, endAnchor } = sides[index];
    let starts = centre(to);
    let ends = centre(from);
    const others = solid.filter((b) => b.id !== from.id && b.id !== to.id);
    const pass = planned.get(index);
    if (pass) {
      const { backwards } = runOf(index, sides[index]);
      const [first, final] = [pass.heights[0], pass.heights[pass.heights.length - 1]];
      const [off, back] = backwards ? [final, first] : [first, final];
      [starts, ends] = [
        { x: off, y: off },
        { x: back, y: back }
      ];
    } else if (!flow || from === to || !isStraightOver(sides[index]) || !goesAcross(index, others)) {
      const route = routeElbow(
        startAnchor ? anchorPoint(from, startAnchor, 0) : sideMidpoint(from, fromSide),
        endAnchor ? anchorPoint(to, endAnchor, 0) : sideMidpoint(to, toSide),
        from,
        to,
        others
      );
      const approach = (points, side, fallback) => {
        const [x0, y0] = points[0];
        const turn = points.find(
          ([x, y]) => horizontal(side) ? Math.abs(y - y0) > 0.5 : Math.abs(x - x0) > 0.5
        );
        return turn ? { x: turn[0], y: turn[1] } : fallback;
      };
      starts = approach(route, fromSide, starts);
      ends = approach([...route].reverse(), toSide, ends);
    }
    for (const [shape2, side, end, toward, at] of [
      [from, fromSide, "start", starts, startAnchor],
      [to, toSide, "end", ends, endAnchor]
    ]) {
      if (at) continue;
      const key = `${shape2.id}\0${side}`;
      onSide.set(key, [...onSide.get(key) ?? [], { index, end, toward }]);
    }
  });
  const result = sides.map((s, index) => {
    const { from, label } = connectors[index];
    if (!isLoop2(connectors[index])) return { ...s };
    const others = (side2) => (taken.get(from) ?? []).filter((t) => t === side2);
    const side = LOOP_SIDES.reduce(
      (best, x) => others(x).length < others(best).length ? x : best
    );
    take(from, side);
    const { width: width2, height } = byId.get(from);
    const [size, words] = horizontal(side) ? [height, 0] : [width2, label?.width ?? 0];
    const half = Math.min(0.4, Math.max(LOOP, words) / 2 / Math.max(1, size));
    return {
      fromSide: side,
      toSide: side,
      startAnchor: anchorAt(side, 0.5 - half),
      endAnchor: anchorAt(side, 0.5 + half),
      loop: true
    };
  });
  const otherOf = ({ index, end }) => connectors[index][end === "start" ? "to" : "from"];
  const apartOn = (list, side, size, corner) => {
    const room = 1 - 2 * corner;
    const least = Math.min(SPREAD / size, room / Math.max(1, list.length - 1));
    const wantedBy = (apartEach) => {
      const wanted2 = list.slice(1).map(() => least);
      for (let k = 0; k < list.length; ) {
        let until = k + 1;
        while (until < list.length && otherOf(list[until]) === otherOf(list[k])) until++;
        const labels = list.slice(k, until).map((e) => connectors[e.index].label);
        const from = k;
        if (labels.some(Boolean)) {
          apartEach(labels).forEach((x, i) => wanted2[from + i] = Math.max(least, x / size));
        }
        k = until;
      }
      return { wanted: wanted2, extra: wanted2.reduce((sum, x) => sum + x - least, 0) };
    };
    const spare = Math.max(0, room - least * (list.length - 1));
    if (!horizontal(side)) {
      const { wanted: wanted2, extra: extra2 } = wantedBy(roomyFor);
      if (extra2 <= spare) return wanted2;
    }
    const { wanted, extra } = wantedBy((labels) => apartFor(labels, horizontal(side)));
    const part = extra > spare ? spare / extra : 1;
    return wanted.map((x) => least + (x - least) * part);
  };
  const fix = ({ index, end }, side, f2) => {
    result[index][end === "start" ? "startAnchor" : "endAnchor"] = anchorAt(side, f2);
  };
  const placed2 = /* @__PURE__ */ new Map();
  for (const [key, list] of onSide) {
    const side = key.slice(key.indexOf("\0") + 1);
    list.sort((p, q) => horizontal(side) ? p.toward.y - q.toward.y : p.toward.x - q.toward.x);
    const box = byId.get(key.slice(0, key.indexOf("\0")));
    const size = Math.max(1, horizontal(side) ? box.height : box.width);
    const meet2 = size < SMALL && list.every((e) => e.end === list[0].end);
    const apart2 = meet2 ? list.slice(1).map(() => 0) : apartOn(list, side, size, cornerOf(box, side));
    const whole = apart2.reduce((sum, x) => sum + x, 0);
    let next = 0.5 - whole / 2;
    const at = list.map((_, k) => k > 0 ? next += apart2[k - 1] : next);
    placed2.set(key, { list, at, apart: apart2 });
    if (list.length > 1) list.forEach((entry, k) => fix(entry, side, at[k]));
  }
  if (!flow) return result;
  const settled = /* @__PURE__ */ new Set();
  const stays = (e) => !!e && settled.has(`${e.index} ${e.end}`);
  const sideOf2 = ({ index, end }) => end === "start" ? [connectors[index].from, result[index].fromSide] : [connectors[index].to, result[index].toSide];
  const reachOf = ([id, side]) => {
    const box = byId.get(id);
    const [origin, size] = horizontal(side) ? [box.y, box.height] : [box.x, box.width];
    return { origin, size, corner: cornerOf(box, side) };
  };
  const besideEnd = (e) => {
    const entry = placed2.get(sideOf2(e).join("\0"));
    const k = entry?.list.findIndex((x) => x.index === e.index && x.end === e.end) ?? -1;
    return entry && k >= 0 ? { entry, k } : null;
  };
  const slide = (ends, to, move) => {
    const at = besideEnd(ends[0]);
    if (!at || ends.some(stays)) return false;
    const { entry, k } = at;
    const { origin, size, corner } = reachOf(sideOf2(ends[0]));
    if (entry.apart.length > 0 && entry.apart.every((x) => x === 0)) {
      return to.every((x) => Math.abs((x - origin) / size - entry.at[k]) * size < 0.5);
    }
    const spreadBy = (apart2) => {
      const places2 = [...entry.at];
      to.forEach((x, i) => places2[k + i] = (x - origin) / size);
      for (const [from, way] of [
        [k, -1],
        [k + ends.length - 1, 1]
      ]) {
        for (let j = from + way; j >= 0 && j < places2.length; j += way) {
          const nearest = places2[j - way] + way * apart2[Math.min(j, j - way)];
          if (way * (places2[j] - nearest) >= -1e-6) break;
          if (stays(entry.list[j])) return null;
          places2[j] = nearest;
        }
      }
      return places2.every((f2) => f2 > corner - 1e-6 && f2 < 1 - corner + 1e-6) ? places2 : null;
    };
    const places = spreadBy(entry.apart) ?? spreadBy(entry.apart.map((x) => Math.min(x, BESIDE3 / size)));
    if (!places) return false;
    if (!move) return true;
    places.forEach((f2, j) => {
      if (f2 !== entry.at[j]) fix(entry.list[j], sideOf2(ends[0])[1], f2);
    });
    entry.at = places;
    return true;
  };
  const axisOf = (index) => horizontal(result[index].fromSide) ? "y" : "x";
  const levelOf = (e) => pointOf(e.index, e.end, result[e.index])[axisOf(e.index)];
  const otherEnd = ({ index, end }) => ({
    ...{ index, toward: { x: 0, y: 0 } },
    end: end === "start" ? "end" : "start"
  });
  const isFacing = (index) => connectors[index].from !== connectors[index].to && isStraightOver(result[index]);
  const alone = (index) => {
    const start = { index, end: "start", toward: { x: 0, y: 0 } };
    return [[start], [otherEnd(start)]];
  };
  const bundles = [];
  const bundled2 = /* @__PURE__ */ new Set();
  for (const { list } of placed2.values()) {
    for (let k = 0, until = 1; k < list.length; k = until, until++) {
      while (until < list.length && otherOf(list[until]) === otherOf(list[k])) until++;
      const here = list.slice(k, until);
      if (here.length < 2 || here.some((e) => bundled2.has(e.index) || !isFacing(e.index))) continue;
      const there = here.map(otherEnd);
      const at = besideEnd(there[0]);
      if (!there.every((e, i) => at?.entry.list[at.k + i]?.index === e.index)) continue;
      bundles.push([here, there]);
      for (const { index } of here) bundled2.add(index);
    }
  }
  connectors.forEach((_, index) => {
    if (isFacing(index) && !bundled2.has(index)) bundles.push(alone(index));
  });
  const gapsOf = ([here, there], room) => {
    if (here.length < 2) return [[]];
    const [a, b] = [here, there].map((ends) => {
      const { entry, k } = besideEnd(ends[0]);
      const { size } = reachOf(sideOf2(ends[0]));
      return entry.apart.slice(k, k + ends.length - 1).map((x) => x * size);
    });
    const [most, least] = [Math.max, Math.min].map((pick) => a.map((x, i) => pick(x, b[i])));
    const whole = least.reduce((sum, x) => sum + x, 0);
    const fitted = least.map((x) => Math.max(BESIDE3, x * room / Math.max(1, whole)));
    return [most, least, ...whole > room ? [fitted] : []];
  };
  const isClear = (ends, levels) => ends.every(({ index }, i) => {
    const { from, to } = connectors[index];
    const axis = axisOf(index);
    const [p, q] = ["start", "end"].map((end) => ({
      ...pointOf(index, end, result[index]),
      [axis]: levels[i]
    }));
    return !solid.some((o) => o.id !== from && o.id !== to && crossesLine(o, p, q, axis));
  });
  const straighten = (bundle) => {
    const [here, there] = bundle;
    const at = bundle.map((ends) => ends.map(levelOf));
    if (at[0].every((x, i) => Math.abs(x - at[1][i]) < 0.5)) return isClear(here, at[0]);
    const [a, b] = [here, there].map((ends) => {
      const { origin, size, corner } = reachOf(sideOf2(ends[0]));
      return [origin + size * corner, origin + size * (1 - corner)];
    });
    const [low, high] = [Math.max(a[0], b[0]), Math.min(a[1], b[1])];
    for (const gaps of gapsOf(bundle, high - low)) {
      const offsets = gaps.reduce((all, gap) => [...all, all[all.length - 1] + gap], [0]);
      const whole = offsets[offsets.length - 1];
      if (whole > high - low + 0.01) continue;
      const [p, q] = at.map(
        (xs) => xs.reduce((sum, x, i) => sum + x - offsets[i], 0) / offsets.length
      );
      for (const start of [p, q, (p + q) / 2]) {
        const to = offsets.map((x) => Math.min(high - whole, Math.max(low, start)) + x);
        if (!isClear(here, to) || !slide(here, to, false) || !slide(there, to, false)) continue;
        slide(here, to, true);
        slide(there, to, true);
        return true;
      }
    }
    return false;
  };
  const straightenTracked = ([[start], [end]]) => {
    const [from, to] = [levelOf(start), levelOf(end)];
    if (isClear([start], [from])) {
      if (Math.abs(from - to) < 0.5 || slide([end], [from], true)) return true;
    }
    return isClear([start], [to]) && slide([start], [to], true);
  };
  const offBy = ([here, there]) => here.reduce((sum, e, i) => sum + Math.abs(levelOf(e) - levelOf(there[i])), 0) / here.length;
  const inOrder3 = bundles.map((bundle) => ({ bundle, off: offBy(bundle) }));
  inOrder3.sort((p, q) => p.off - q.off);
  for (const { bundle } of inOrder3) {
    const isTracked = bundle.some((ends) => !besideEnd(ends[0]));
    const parts = isTracked || bundle[0].length < 2 ? [bundle] : [bundle, ...bundle[0].map((e) => alone(e.index))];
    for (const part of parts) {
      if (part[0].some(stays)) continue;
      if (!(isTracked ? straightenTracked(part) : straighten(part))) continue;
      for (const e of part.flat()) settled.add(`${e.index} ${e.end}`);
    }
  }
  connectors.forEach((c, index) => {
    const r = result[index];
    if (r.loop) return;
    const [leaving, arriving] = openSides(byId.get(c.from), byId.get(c.to), solid);
    if (!r.startAnchor && r.fromSide !== leaving) r.startAnchor = anchorAt(r.fromSide, 0.5);
    if (!r.endAnchor && r.toSide !== arriving) r.endAnchor = anchorAt(r.toSide, 0.5);
  });
  const past = passes(result, planned);
  for (const way of ["y", "x"]) {
    const all = way === "y" ? solid : solid.map(turnedOver);
    const mine = connectors.map((_, index) => index).filter(
      (index) => connectors[index].from !== connectors[index].to && isStraightOver(result[index]) && axisOf(index) === way
    );
    const parts = mine.flatMap((index) => {
      const run2 = runOf(index, result[index]);
      const { label } = connectors[index];
      const on = run2.by;
      const needs = (way === "y" ? label?.width : label?.height) ?? 0;
      const labelled = (side) => label && on === side ? { label: { on, needs } } : {};
      const { left, right } = run2;
      const pass = past.get(index);
      if (!pass) return [{ index, run: { left, right, ...on && labelled(on) } }];
      const heights = [left.y, ...pass.heights, right.y];
      return pass.rooms.map(([start, end], k) => {
        const [isFirst, isLast] = [k === 0, k === pass.rooms.length - 1];
        return {
          index,
          run: {
            left: isFirst ? left : { x: start - EDGE, y: heights[k] },
            right: isLast ? right : { x: end + EDGE, y: heights[k + 1] },
            ...isFirst ? labelled("left") : isLast ? labelled("right") : {}
          }
        };
      });
    });
    const turns = lanesFor(
      parts.map((p) => p.run),
      (k) => {
        const { from, to } = connectors[parts[k].index];
        return all.filter((b) => b.id !== from && b.id !== to);
      }
    );
    for (const index of mine) {
      const at = parts.flatMap((p, k) => p.index === index ? [turns[k]] : []);
      const { left, right, backwards } = runOf(index, result[index]);
      const along = (x) => {
        const f2 = (x - left.x) / (right.x - left.x);
        return Math.round((backwards ? 1 - f2 : f2) * 1e3) / 1e3;
      };
      const pass = past.get(index);
      if (!pass) {
        if (at[0] !== null) result[index].turns = [along(at[0])];
        continue;
      }
      const turnsAt = pass.rooms.map(([start], k) => along(at[k] ?? start));
      const asides = pass.heights.map((y) => Math.round(y - (left.y + right.y) / 2));
      const inTurn = turnsAt.flatMap((t, k) => k < asides.length ? [t, asides[k]] : [t]);
      result[index].turns = backwards ? inTurn.reverse() : inTurn;
    }
  }
  return result;
}
function crossesLine(b, p, q, level) {
  const [low, high] = [Math.min(p[level], q[level]) - 6, Math.max(p[level], q[level]) + 6];
  const along = level === "y" ? "x" : "y";
  const [from, to] = [Math.min(p[along], q[along]), Math.max(p[along], q[along])];
  const size = { x: b.width, y: b.height };
  return b[level] < high && b[level] + size[level] > low && b[along] < to && b[along] + size[along] > from;
}

// ../export/src/layoutScene.ts
var dagre = dagreNs.default ?? dagreNs;
var NODE_TYPES = /* @__PURE__ */ new Set([
  "rectangle",
  "ellipse",
  "diamond",
  "triangle",
  "cylinder",
  "queue",
  "portal",
  "image",
  "table"
]);
var MAX_NODE_WIDTH = 240;
var MAX_WORD_WIDTH = 360;
var LONGEST_SIDE = 420;
var MAX_TEXT_WIDTH = 320;
var END_GAP = 4;
function estimateTextWidth(text, fontSize) {
  return Math.max(...text.split("\n").map((l) => l.length)) * fontSize * 0.56;
}
function wrapWords(text, width2, fontSize) {
  const perLine = Math.max(1, Math.floor(width2 / (fontSize * 0.56)));
  return text.split("\n").flatMap((paragraph) => {
    if (paragraph.length <= perLine) return [paragraph];
    const lines = [""];
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      const line2 = lines[lines.length - 1];
      if (line2 && line2.length + 1 + word.length > perLine) lines.push(word);
      else lines[lines.length - 1] = line2 ? `${line2} ${word}` : word;
    }
    return lines;
  });
}
var wrappedLines = (text, width2, fontSize) => wrapWords(text, width2, fontSize).length;
var isPlain2 = (el) => el.strokeColor.toLowerCase() === "#1e1e1e" && el.backgroundColor === "transparent";
var stencilOf = (el) => el.type === "rectangle" ? el.stencil ?? null : null;
function labelBox(el, words = "") {
  const shape2 = { ...el, stencil: stencilOf(el) };
  const beside = roomBesideIcon(shape2);
  const longest = estimateTextWidth(words.replace(/\s+/g, "\n"), 16);
  return beside && longest <= beside.width ? beside : labelRoom(shape2);
}
function fittedTable(table, said) {
  const { rows, columns } = tableLayout(table);
  const { padX, padY, row: usual2 } = cellSpace(table);
  const texts = writtenCells({ ...table });
  const merged2 = mergedCells(table);
  const over = (cell) => merged2.get(cellKey(cell.row, cell.column)) ?? { rows: [cell.row], columns: [cell.column] };
  const widths = new Map(
    columns.map(({ id, size }) => {
      if (said?.widths[id] !== void 0) return [id, size];
      const longest = texts.filter(({ cell }) => cell.column === id && over(cell).columns.length === 1).map(({ text }) => estimateTextWidth(text.text, text.fontSize));
      const wide = Math.ceil(Math.max(0, ...longest) * 1.15) + padX * 2;
      return [id, Math.min(320, Math.max(80, wide))];
    })
  );
  const sum = (ids, sizes) => ids.reduce((all, id) => all + sizes.get(id), 0);
  const heights = new Map(rows.map(({ id }) => [id, table.rows[id].min ?? usual2]));
  const needs = texts.map(({ cell, text }) => {
    const area = over(cell);
    const lines = wrappedLines(text.text, sum(area.columns, widths) - padX * 2, text.fontSize);
    return { rows: area.rows, height: lines * text.fontSize * text.lineHeight + padY * 2 };
  });
  for (const { rows: ids, height: height2 } of needs.sort((a, b) => a.rows.length - b.rows.length)) {
    const last = ids[ids.length - 1];
    const lacks = Math.ceil(height2) - sum(ids, heights);
    if (lacks > 0) heights.set(last, heights.get(last) + lacks);
  }
  const sized2 = {
    columns: Object.fromEntries(
      columns.map(({ id }) => [id, { ...table.columns[id], size: widths.get(id) }])
    ),
    rows: Object.fromEntries(
      rows.map(({ id }) => [id, { ...table.rows[id], size: heights.get(id) }])
    )
  };
  const { width: width2, height } = tableLayout(sized2);
  return { ...sized2, width: width2, height };
}
function sizeFor(el, label) {
  if (isFreeText(el)) {
    const width3 = Math.min(MAX_TEXT_WIDTH, Math.ceil(estimateTextWidth(label, el.fontSize)));
    const lines = wrappedLines(label, width3, el.fontSize);
    return { width: width3, height: Math.ceil(lines * el.fontSize * el.lineHeight) };
  }
  const stencil = stencilById(stencilOf(el));
  const base = stencil?.size ?? (el.type === "portal" ? { width: 200, height: 90 } : el.type === "cylinder" ? { width: 160, height: 110 } : labelShare(el.type) < 1 ? { width: 180, height: 100 } : { width: 180, height: 80 });
  if (!label || stencil) {
    const width3 = label ? wideEnough(el, base, label) : base.width;
    const size = { width: width3, height: base.height };
    return { width: width3, height: Math.max(base.height, heightFor(el, size, label)) };
  }
  const k = labelShare(el.type);
  let wanted;
  if (el.type === "portal") {
    const { name } = portalCard({ ...el, ...base });
    wanted = estimateTextWidth(label, PORTAL_TITLE.card.fontSize) * 1.08 + base.width - name.width;
  } else {
    const icon = iconRoom({ ...el, ...base, stencil: null });
    wanted = (estimateTextWidth(label, 16) + labelPadding(el.type) * 2 + 24 + icon) / k;
  }
  const width2 = Math.round(
    Math.min(MAX_NODE_WIDTH / (k < 1 ? k : 1), Math.max(base.width, wanted))
  );
  return {
    width: width2,
    height: Math.max(base.height, heightFor(el, { width: width2, height: base.height }, label))
  };
}
function wideEnough(el, base, label) {
  const longest = estimateTextWidth(label.replace(/\s+/g, "\n"), 16);
  let width2 = base.width;
  for (let i = 0; i < 4 && width2 < MAX_WORD_WIDTH; i++) {
    const room = labelBox({ ...el, ...base, width: width2 }, label).width;
    if (room >= longest) break;
    width2 = Math.min(MAX_WORD_WIDTH, Math.ceil(width2 + (longest - room)));
  }
  return width2;
}
function heightFor(el, size, label) {
  if (!label) return 0;
  const probe = { ...el, ...size };
  const box = labelBox(probe, label);
  const lines = wrappedLines(label, box.width, 16);
  const needed = lines * 16 * 1.25;
  const caps = labelInsets(probe.type, probe.width, probe.height, stencilOf(probe));
  return Math.ceil((needed + LABEL_PADDING * 2) / labelShare(el.type) + caps.top + caps.bottom);
}
function midpointOf(path) {
  let total = 0;
  for (let i = 1; i < path.length; i++) {
    total += Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y);
  }
  let left = total / 2;
  for (let i = 1; i < path.length; i++) {
    const seg = Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y);
    if (seg >= left && seg > 0) {
      const t = left / seg;
      return {
        x: path[i - 1].x + (path[i].x - path[i - 1].x) * t,
        y: path[i - 1].y + (path[i].y - path[i - 1].y) * t
      };
    }
    left -= seg;
  }
  return path[0];
}
var MAX_LABEL_WIDTH = 200;
var labelSize = (text, fontSize) => {
  const width2 = Math.min(MAX_LABEL_WIDTH, estimateTextWidth(text, fontSize) + 10);
  return { width: width2, height: wrappedLines(text, width2, fontSize) * fontSize * 1.25 };
};
var roomForLabel = (text) => {
  const { width: width2, height } = labelSize(text, 14);
  return { width: width2 + 16, height: height + 10 };
};
var RANKERS = ["network-simplex", "tight-tree", "longest-path"];
function layoutLevel(nodes, arrows, labelOf, direction, ranker, origin, inCells) {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const labelled = arrows.map((a) => labelOf(a.id)?.text ?? "");
  const placedAs = (id) => {
    const at = inCells.get(id);
    return at ? placedAs(at.table) : id;
  };
  const holding = (id) => {
    const at = inCells.get(id);
    return at ? [at.table, ...holding(at.table)] : [];
  };
  const g = new dagre.graphlib.Graph({ multigraph: true });
  g.setGraph({
    rankdir: direction,
    ranker,
    nodesep: 60,
    ranksep: labelled.some(Boolean) ? 70 : 80,
    edgesep: 30,
    marginx: 0,
    marginy: 0
  });
  g.setDefaultEdgeLabel(() => ({}));
  const free = nodes.filter((n) => !inCells.has(n.id));
  const links = arrows.map((a, i) => ({
    from: a.startBinding.elementId,
    to: a.endBinding.elementId,
    fromTrack: a.startBinding.track,
    toTrack: a.endBinding.track,
    ...labelled[i] && { label: roomForLabel(labelled[i]) }
  }));
  const beside = roomSideBySide(links, direction);
  for (const n of free) {
    const isBox = n.type === "portal" || n.type === "rectangle" && !stencilOf(n);
    const long = isBox ? Math.min(LONGEST_SIDE, beside.get(n.id) ?? 0) : 0;
    if (direction === "LR" || direction === "RL") n.height = Math.max(n.height, long);
    else n.width = Math.max(n.width, long);
  }
  for (const n of free) g.setNode(n.id, { width: n.width, height: n.height });
  const loops = [];
  arrows.forEach((a, i) => {
    const text = labelled[i];
    const from = placedAs(a.startBinding.elementId);
    const to = placedAs(a.endBinding.elementId);
    if (from === to) {
      if (isLoop(a)) loops.push({ from, to, ...text && { label: roomForLabel(text) } });
      return;
    }
    g.setEdge(from, to, text ? { ...roomForLabel(text), labelpos: "c" } : {}, `e${i}`);
  });
  layOutLayers(dagre, g, direction);
  const settled = settle(
    free.map((n) => ({
      id: n.id,
      width: n.width,
      height: n.height,
      ...g.node(n.id)
    })),
    [
      ...g.edges().map((e) => {
        const { points, width: width2, height } = g.edge(e);
        return {
          from: e.v,
          to: e.w,
          points,
          ...width2 && height ? { label: { width: width2, height } } : {}
        };
      }),
      ...loops
    ],
    direction
  );
  for (const n of free) {
    const at = settled.get(n.id);
    n.x = Math.round(at.x + origin.x);
    n.y = Math.round(at.y + origin.y);
  }
  for (const [id, { table, x, y }] of inCells) {
    const n = byId.get(id);
    const holder = byId.get(table);
    Object.assign(n, { x: holder.x + x, y: holder.y + y });
  }
  for (const n of nodes) {
    const label = labelOf(n.id);
    if (label) Object.assign(label, labelBox(n, label.text));
  }
  const ends = rightAngleEnds(
    nodes.map((n) => ({ ...boxOf2(n), ...isTable(n) ? { table: n } : { shape: n } })),
    links,
    direction
  );
  const paths = arrows.map((a, i) => {
    const from = byId.get(a.startBinding.elementId);
    const to = byId.get(a.endBinding.elementId);
    const { fromSide, toSide, startAnchor, endAnchor, turns, loop } = ends[i];
    const at = (shape2, anchor) => {
      const { x, y } = anchorOnOutline(shape2, anchor, END_GAP);
      return [x, y];
    };
    const start = at(from, startAnchor ?? SIDE_DOT[fromSide]);
    const end = at(to, endAnchor ?? SIDE_DOT[toSide]);
    a.startBinding = bindingAt(from.id, startAnchor, a.startBinding.track);
    a.endBinding = bindingAt(to.id, endAnchor, a.endBinding.track);
    if (loop) for (const end2 of [a.startBinding, a.endBinding]) end2.fixed = true;
    const around = /* @__PURE__ */ new Set([from.id, to.id, ...holding(from.id), ...holding(to.id)]);
    const others = nodes.filter((n) => !around.has(n.id));
    const label = labelOf(a.id)?.width;
    if (turns) a.elbowTurns = turns;
    else delete a.elbowTurns;
    return routeElbow(start, end, from, to, others, 0, label, turns).map(([x, y]) => ({ x, y }));
  });
  arrows.forEach((a, i) => {
    const path = paths[i];
    a.routingMode = "elbow";
    a.x = path[0].x;
    a.y = path[0].y;
    a.points = path.map((p) => [p.x - path[0].x, p.y - path[0].y]);
    const xs = a.points.map((p) => p[0]);
    const ys = a.points.map((p) => p[1]);
    a.width = Math.max(...xs) - Math.min(...xs);
    a.height = Math.max(...ys) - Math.min(...ys);
    a.elbowManualRoute = false;
    const label = labelOf(a.id);
    if (label) {
      const mid = midpointOf(path);
      const { width: width2, height } = labelSize(label.text, label.fontSize);
      Object.assign(label, { x: mid.x - width2 / 2, y: mid.y - height / 2, width: width2, height });
    }
  });
}
var isLoop = ({ startBinding: a, endBinding: b }) => !!a && a.elementId === b?.elementId && !(a.track && b.track);
var betweenRows = ({ startBinding: a, endBinding: b }) => !!a?.track && !!b?.track && a.track.axis === b.track.axis && a.track.id !== b.track.id;
var SIDE_DOT = {
  top: [0.5, 0],
  right: [1, 0.5],
  bottom: [0.5, 1],
  left: [0, 0.5]
};
var boxOf2 = ({ id, x, y, width: width2, height }) => ({ id, x, y, width: width2, height });
function cellsOf(nodes) {
  const tables = nodes.filter((n) => isTable(n));
  if (tables.length === 0) return [];
  const tableOf = tableOfEach(nodes);
  return tables.sort((a, b) => a.width * a.height - b.width * b.height).map((table) => ({
    table: table.id,
    shapes: shapesInCells({ ...table }, nodes).filter(
      (shape2) => shape2.elements.every((el) => tableOf.get(el.id) === table.id)
    )
  })).filter(({ shapes }) => shapes.length > 0);
}
function putInCells(cells, byId) {
  const placed2 = /* @__PURE__ */ new Map();
  for (const { table: id, shapes } of cells) {
    let table = { ...byId.get(id) };
    const stacks = /* @__PURE__ */ new Map();
    for (const { cell, elements } of shapes) {
      const key = cellKey(cell.row, cell.column);
      const stack = stacks.get(key) ?? { cell, elements: [] };
      stack.elements.push(...elements.map((el) => byId.get(el.id)));
      stacks.set(key, stack);
    }
    const words = /* @__PURE__ */ new Map();
    for (const [key, { cell, elements }] of stacks) {
      const text = cellText(table, cell);
      const said = text?.text.trim() ? text : null;
      if (said) {
        const lines = wrappedLines(said.text, said.width, said.fontSize);
        words.set(key, lines * said.fontSize * said.lineHeight + cellSpace(table).padY);
        const top = { [key]: { verticalAlign: "top" } };
        table = { ...table, ...changeCells(table, top) };
      }
      table = withCellSize(table, cell, {
        width: Math.max(...elements.map((el) => el.width)) + CELL_ROOM * 2,
        height: elements.reduce((sum, el) => sum + el.height + CELL_ROOM, CELL_ROOM) + (words.get(key) ?? 0)
      });
    }
    for (const [key, { cell, elements }] of stacks) {
      const at = cellBox(table, cell);
      let y = at.y + CELL_ROOM + (words.get(key) ?? 0);
      for (const el of elements) {
        placed2.set(el.id, { table: id, x: at.x + CELL_ROOM, y });
        y += el.height + CELL_ROOM;
      }
    }
    Object.assign(byId.get(id), table);
  }
  return new Map([...placed2].reverse());
}
var bindingAt = (elementId, anchor, track) => ({
  elementId,
  gap: END_GAP,
  ...anchor ? { anchor } : {},
  ...anchor && track ? { track } : {}
});
function crossingsOf(arrows) {
  const paths = arrows.map((a) => a.points.map(([x, y]) => ({ x: a.x + x, y: a.y + y })));
  let crossings2 = 0;
  for (let i = 0; i < paths.length; i++) {
    for (let j = i + 1; j < paths.length; j++) {
      if (pathsCross(paths[i], paths[j])) crossings2 += 1;
    }
  }
  return crossings2;
}
function scoreLevel(nodes, arrows) {
  const paths = arrows.map((a) => a.points.map(([x, y]) => ({ x: a.x + x, y: a.y + y })));
  let crossings2 = 0;
  for (let i = 0; i < paths.length; i++) {
    for (let j = i + 1; j < paths.length; j++) {
      if (pathsCross(paths[i], paths[j])) crossings2 += 1;
    }
  }
  let length = 0;
  for (const p of paths) {
    for (let k = 1; k < p.length; k++)
      length += Math.hypot(p[k].x - p[k - 1].x, p[k].y - p[k - 1].y);
  }
  const xs = nodes.flatMap((n) => [n.x, n.x + n.width]);
  const ys = nodes.flatMap((n) => [n.y, n.y + n.height]);
  const w = Math.max(...xs) - Math.min(...xs);
  const h = Math.max(...ys) - Math.min(...ys);
  const aspect = Math.abs(Math.log(w / Math.max(1, h) / 1.6));
  return crossings2 * 1e6 + length + aspect * 400;
}
function pathsCross(p, q) {
  for (let s = 1; s < p.length; s++) {
    for (let t = 1; t < q.length; t++) {
      if (segmentsCross(p[s - 1], p[s], q[t - 1], q[t])) return true;
    }
  }
  return false;
}
function layoutScene(scene, options = {}) {
  const direction = options.direction ?? "auto";
  const origin = options.origin ?? { x: 100, y: 100 };
  const elements = scene.elements.map((el) => ({ ...el }));
  const byId = new Map(elements.map((el) => [el.id, el]));
  const labelOf = /* @__PURE__ */ new Map();
  for (const el of elements) {
    if (el.type === "text" && el.containerId && !el.isDeleted) {
      labelOf.set(el.containerId, el);
    }
  }
  const nameOf2 = (el) => el.type === "portal" ? el.label : isFreeText(el) ? el.text : labelOf.get(el.id)?.text ?? "";
  for (const diagram of scene.diagrams) {
    const nodes = elements.filter(
      (el) => el.diagramId === diagram.id && !el.isDeleted && (NODE_TYPES.has(el.type) || isFreeText(el))
    );
    if (nodes.length === 0) continue;
    const cells = cellsOf(nodes);
    const nodeIds = new Set(nodes.map((n) => n.id));
    const arrows = elements.filter(
      (el) => el.diagramId === diagram.id && !el.isDeleted && (el.type === "arrow" || el.type === "line") && !!el.startBinding && !!el.endBinding && nodeIds.has(el.startBinding.elementId) && nodeIds.has(el.endBinding.elementId) && (el.startBinding.elementId !== el.endBinding.elementId || // (A table's row can point to another of its rows)
      betweenRows(el))
    );
    for (const n of nodes) {
      if (n.type === "table") {
        Object.assign(n, fittedTable(n, scene.looks?.get(n.id)));
        continue;
      }
      const { width: width2, height } = sizeFor(n, nameOf2(n));
      n.width = width2;
      n.height = height;
      if (isFreeText(n)) {
        if (height > n.text.split("\n").length * n.fontSize * n.lineHeight + 1)
          n.autoResize = false;
        continue;
      }
      const colors = isPlain2(n) ? patternColors({ stencil: stencilOf(n), type: n.type }) : null;
      if (colors) {
        n.strokeColor = colors.strokeColor;
        n.backgroundColor = colors.backgroundColor;
        n.fillStyle = "solid";
        if (stencilOf(n) === "sticky-note") n.strokeWidth = 0;
        else if (n.strokeWidth === 2) n.strokeWidth = TONE_OUTLINE;
      }
    }
    const inCells = putInCells(cells, byId);
    const candidates = direction === "auto" ? ["TB", "LR"].flatMap(
      (d) => RANKERS.map((ranker) => ({ direction: d, ranker }))
    ) : [{ direction, ranker: "network-simplex" }];
    const rank = (r) => [
      r.crossings,
      r.across ? 0 : 1,
      r.score
    ];
    const better = (p, q) => {
      for (let k = 0; k < p.length; k++) if (p[k] !== q[k]) return p[k] < q[k];
      return false;
    };
    let best = null;
    for (const c of candidates) {
      const copies = /* @__PURE__ */ new Map();
      for (const el of [...nodes, ...arrows]) copies.set(el.id, { ...el });
      for (const el of [...nodes, ...arrows]) {
        const label = labelOf.get(el.id);
        if (label) copies.set(label.id, { ...label });
      }
      const copyNodes = nodes.map((n) => copies.get(n.id));
      const copyArrows = arrows.map((a) => copies.get(a.id));
      const copyLabel = (id) => {
        const label = labelOf.get(id);
        return label ? copies.get(label.id) : void 0;
      };
      layoutLevel(copyNodes, copyArrows, copyLabel, c.direction, c.ranker, origin, inCells);
      const found = {
        score: scoreLevel(copyNodes, copyArrows),
        crossings: crossingsOf(copyArrows),
        across: c.direction === "LR" || c.direction === "RL",
        laid: copies
      };
      if (!best || better(rank(found), rank(best))) best = found;
    }
    for (const [id, laid] of best.laid) Object.assign(byId.get(id), laid);
  }
  const { diagrams, rootDiagramId } = scene;
  return { diagrams, elements, rootDiagramId };
}
function segmentsCross(a, b, c, d) {
  const cross = (p, q, r) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  const d1 = cross(c, d, a);
  const d2 = cross(c, d, b);
  const d3 = cross(a, b, c);
  const d4 = cross(a, b, d);
  return d1 * d2 < 0 && d3 * d4 < 0;
}
function layoutReport(scene) {
  const labelOf = /* @__PURE__ */ new Map();
  for (const el of scene.elements) {
    if (el.type === "text" && el.containerId && !el.isDeleted) {
      labelOf.set(el.containerId, el.text);
    }
  }
  const byId = new Map(scene.elements.map((el) => [el.id, el]));
  const nameOf2 = (id) => {
    const el = byId.get(id);
    if (el?.type === "portal") return el.label;
    return el && isFreeText(el) ? el.text : labelOf.get(id) ?? id;
  };
  return scene.diagrams.map((d) => {
    const shapes = scene.elements.filter(
      (el) => el.diagramId === d.id && !el.isDeleted && NODE_TYPES.has(el.type)
    );
    const arrows = scene.elements.filter(
      (el) => el.diagramId === d.id && !el.isDeleted && (el.type === "arrow" || el.type === "line")
    );
    const paths = arrows.map((a) => a.points.map(([x, y]) => ({ x: a.x + x, y: a.y + y })));
    const crossings2 = [];
    const between = (a) => `${nameOf2(a.startBinding?.elementId ?? "")} \u2192 ${nameOf2(a.endBinding?.elementId ?? "")}`;
    for (let i = 0; i < arrows.length; i++) {
      for (let j = i + 1; j < arrows.length; j++) {
        if (pathsCross(paths[i], paths[j]))
          crossings2.push([between(arrows[i]), between(arrows[j])]);
      }
    }
    const degree = /* @__PURE__ */ new Map();
    for (const a of arrows) {
      for (const id of [a.startBinding?.elementId, a.endBinding?.elementId]) {
        if (id) degree.set(id, (degree.get(id) ?? 0) + 1);
      }
    }
    return {
      diagramId: d.id,
      title: d.title,
      shapes: shapes.length,
      connectors: arrows.length,
      crossings: crossings2,
      busiest: shapes.map((s) => ({ name: nameOf2(s.id), connectors: degree.get(s.id) ?? 0 })).filter((s) => s.connectors > 0).sort((p, q) => q.connectors - p.connectors).slice(0, 3),
      unconnected: shapes.filter((s) => !degree.has(s.id)).map((s) => nameOf2(s.id))
    };
  });
}

// src/draw/drawCli.ts
var CROWDED = 12;
function describeReport(levels, problems) {
  const out = [];
  for (const p of problems) out.push(`problem (line ${p.line}): ${p.message}`);
  for (const level of levels) {
    out.push(
      `level "${level.title}": ${level.shapes} shapes, ${level.connectors} connectors, ${level.crossings.length} crossing${level.crossings.length === 1 ? "" : "s"}`
    );
    for (const [a, b] of level.crossings.slice(0, 6)) out.push(`  crossing: ${a}  \xD7  ${b}`);
    if (level.crossings.length > 6) out.push(`  \u2026and ${level.crossings.length - 6} more`);
    if (level.shapes > CROWDED) {
      out.push(`  crowded: more than ${CROWDED} shapes; group related ones behind a [portal]`);
    }
    const hub = level.busiest[0];
    if (hub && hub.connectors > 6) {
      out.push(
        `  hub: "${hub.name}" has ${hub.connectors} connectors; consider splitting what it does`
      );
    }
    if (level.unconnected.length > 0) {
      out.push(`  unconnected: ${level.unconnected.map((n) => `"${n}"`).join(", ")}`);
    }
  }
  return out.join("\n");
}
function main(argv) {
  const args = argv.slice(2);
  const input = args.find((a) => !a.startsWith("--") && !isFlagValue(args, a));
  if (!input) {
    console.error("usage: node build.mjs map.md [--out map.mavisdraw] [--direction auto|TB|LR]");
    return 2;
  }
  const out = valueOf(args, "--out") ?? input.replace(/\.(md|markdown|txt)$/i, "") + ".mavisdraw";
  const asked = (valueOf(args, "--direction") ?? "auto").toUpperCase();
  if (!["AUTO", "TB", "LR", "BT", "RL"].includes(asked)) {
    console.error(`--direction must be auto, TB or LR (got ${asked})`);
    return 2;
  }
  const direction = asked === "AUTO" ? "auto" : asked;
  const markdown = readFileSync(input, "utf8");
  const problems = checkMarkdown(markdown);
  const scene = layoutScene(deserializeScene(markdown), { direction });
  const file = {
    type: "mavisdraw",
    version: 1,
    appVersion: "0.1.0",
    exportedAt: Date.now(),
    scene
  };
  writeFileSync(out, JSON.stringify(file, null, 2) + "\n");
  console.log(`wrote ${out}`);
  console.log(describeReport(layoutReport(scene), problems));
  return 0;
}
function valueOf(args, flag) {
  const i = args.indexOf(flag);
  return i >= 0 ? args[i + 1] : void 0;
}
function isFlagValue(args, arg) {
  const i = args.indexOf(arg);
  return i > 0 && args[i - 1].startsWith("--");
}
if (process.argv[1] && /build\.mjs$|drawCli\.ts$/.test(process.argv[1])) {
  process.exitCode = main(process.argv);
}
export {
  checkMarkdown,
  describeReport
};
