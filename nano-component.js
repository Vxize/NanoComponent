/**
 * NanoComponents - Enhanced component system for NanoTemplate
 * Features: Named slots, better nesting, auto-loading from folder
 * 
 * Usage:
 *   await NanoComponents.loadFromFolder('/components');
 *   const html = NanoComponents.processComponents(template);
 */

class NanoComponents {
  // Store registered components
  static components = {};

  // Configuration
  static config = {
    componentFolder: '/components',
    componentExtension: '.html',
    debug: false
  };

  /**
   * Configure NanoComponents
   * @param {Object} options - Configuration options
   */
  static configure(options = {}) {
    this.config = { ...this.config, ...options };
  }

  /**
   * Register a component from a template element or HTML string
   * @param {string} name - Component name (e.g., "x-button")
   * @param {HTMLElement|string} templateElement - Template element or HTML string
   */
  static register(name, templateElement) {
    if (typeof templateElement === 'string') {
      this.components[name] = templateElement;
    } else {
      this.components[name] = templateElement.innerHTML;
    }

    if (this.config.debug) {
      console.log(`[NanoComponents] Registered: ${name}`);
    }
  }

  /**
   * Register all components from <template id="x-*"> tags in the document
   */
  static registerAll() {
    const templates = document.querySelectorAll('template[id^="x-"]');
    templates.forEach(template => {
      const name = template.id;
      this.register(name, template);
    });

    if (this.config.debug) {
      console.log(`[NanoComponents] Registered ${templates.length} components from DOM`);
    }
  }

  /**
   * Load component from a file
   * @param {string} name - Component name
   * @param {string} url - URL to component HTML file
   */
  static async loadComponent(name, url) {
    try {
      const response = await fetch(url);
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }
      const html = await response.text();
      this.register(name, html);

      if (this.config.debug) {
        console.log(`[NanoComponents] Loaded from file: ${name} (${url})`);
      }
    } catch (error) {
      console.error(`[NanoComponents] Error loading ${name} from ${url}:`, error.message);
    }
  }

  /**
   * Load multiple components from files
   * @param {Object} components - Object mapping component names to URLs
   */
  static async loadComponents(components) {
    const promises = Object.entries(components).map(([name, url]) =>
      this.loadComponent(name, url)
    );
    await Promise.all(promises);
  }

  /**
   * Auto-discover and load all components from a folder
   * Scans for component files and loads them automatically
   * @param {string} folder - Folder path (default: from config)
   * @param {string[]} componentNames - Optional list of component names to load
   */
  static async loadFromFolder(folder = null, componentNames = null) {
    folder = folder || this.config.componentFolder;

    if (this.config.debug) {
      console.log(`[NanoComponents] Loading components from: ${folder}`);
    }

    try {
      // If component names are provided, load them directly
      if (componentNames && Array.isArray(componentNames)) {
        await this.loadComponentsByNames(folder, componentNames);
        return;
      }

      // Try to fetch an index file that lists all components
      const indexUrl = `${folder}/index.json`;

      try {
        const response = await fetch(indexUrl);
        if (response.ok) {
          const componentList = await response.json();

          if (Array.isArray(componentList)) {
            await this.loadComponentsByNames(folder, componentList);
          } else if (typeof componentList === 'object') {
            // If it's an object with custom paths
            await this.loadComponents(componentList);
          }

          if (this.config.debug) {
            console.log(`[NanoComponents] Loaded ${Object.keys(this.components).length} components from index`);
          }
          return;
        }
      } catch (indexError) {
        // Index file doesn't exist, continue with auto-discovery
      }

      // Fallback: Try common component names
      const commonComponents = [
        'button', 'card', 'alert', 'badge', 'input', 'form',
        'modal', 'table', 'list', 'nav', 'header', 'footer'
      ];

      if (this.config.debug) {
        console.log('[NanoComponents] No index.json found, trying common component names...');
      }

      await this.loadComponentsByNames(folder, commonComponents);

    } catch (error) {
      console.error('[NanoComponents] Error in loadFromFolder:', error);
    }
  }

  /**
   * Load components by their names from a folder
   * @param {string} folder - Folder path
   * @param {string[]} names - Array of component names (without x- prefix)
   */
  static async loadComponentsByNames(folder, names) {
    const promises = names.map(async (name) => {
      const componentName = name.startsWith('x-') ? name : `x-${name}`;
      const url = `${folder}/${name}${this.config.componentExtension}`;

      try {
        await this.loadComponent(componentName, url);
      } catch (error) {
        // Silently skip components that don't exist
        if (this.config.debug) {
          console.log(`[NanoComponents] Component not found: ${componentName} (${url})`);
        }
      }
    });

    await Promise.all(promises);
  }

  /**
   * Process components in HTML string with named slot support
   * @param {string} html - HTML string with component tags
   * @param {number} depth - Recursion depth for nested components
   * @returns {string} Processed HTML
   */
  static processComponents(html, depth = 0) {
    // Prevent infinite recursion
    if (depth > 10) {
      console.warn('[NanoComponents] Max nesting depth (10) reached');
      return html;
    }

    let processed = html;
    let hasComponents = false;

    // Match component tags: <x-name ... /> or <x-name ...>...</x-name>
    const componentRegex = /<(x-[\w-]+)([^>]*?)(?:\/>|>([\s\S]*?)<\/\1>)/g;

    processed = processed.replace(componentRegex, (match, tagName, attributes, content) => {
      hasComponents = true;

      // Get component template
      const template = this.components[tagName];
      if (!template) {
        console.warn(`[NanoComponents] Component "${tagName}" not found`);
        return match;
      }

      // Parse attributes
      const props = this.parseAttributes(attributes);

      // Process slots (both default and named)
      const slots = this.parseSlots(content || '');

      // Add default slot
      props.slot = slots.default || '';

      // Add named slots
      Object.keys(slots).forEach(slotName => {
        if (slotName !== 'default') {
          props[slotName] = slots[slotName];
        }
      });

      // Process template with props using NanoTemplate
      let rendered = NanoTemplate.processTemplate(template, props);

      // Process any remaining <x-slot> tags that weren't filled
      rendered = rendered.replace(/<x-slot[^>]*>[\s\S]*?<\/x-slot>/g, '');

      return rendered;
    });

    // If we found components, process again for nested components
    if (hasComponents && depth < 10) {
      processed = this.processComponents(processed, depth + 1);
    }

    return processed;
  }

  /**
   * Parse named slots from content
   * @param {string} content - Content between component tags
   * @returns {Object} Object with slot names as keys and content as values
   */
  static parseSlots(content) {
    const slots = {};

    if (!content || !content.trim()) {
      return slots;
    }

    // Match named slots: <x-slot name="header">...</x-slot>
    const namedSlotRegex = /<x-slot\s+name=["']([^"']+)["'][^>]*>([\s\S]*?)<\/x-slot>/g;
    let match;
    let hasNamedSlots = false;

    while ((match = namedSlotRegex.exec(content)) !== null) {
      const [fullMatch, slotName, slotContent] = match;
      slots[slotName] = slotContent.trim();
      hasNamedSlots = true;
    }

    // If there are named slots, extract default content (everything outside named slots)
    if (hasNamedSlots) {
      let defaultContent = content;

      // Remove all named slots from content to get default slot
      defaultContent = defaultContent.replace(namedSlotRegex, '');
      slots.default = defaultContent.trim();
    } else {
      // No named slots, everything is default slot
      slots.default = content.trim();
    }

    return slots;
  }

  /**
   * Parse HTML attributes into an object
   * @param {string} attributeString - Attribute string from HTML tag
   * @returns {Object} Parsed attributes
   */
  static parseAttributes(attributeString) {
    const props = {};

    if (!attributeString || !attributeString.trim()) {
      return props;
    }

    // Match: attribute="value" or attribute='value' or attribute=value
    // Also support kebab-case attributes (data-id, aria-label, etc.)
    const attrRegex = /([\w-]+)=["']?([^"'\s>]+)["']?/g;
    let match;

    while ((match = attrRegex.exec(attributeString)) !== null) {
      const [, name, value] = match;
      // Convert kebab-case to camelCase for props
      const propName = name.replace(/-([a-z])/g, (g) => g[1].toUpperCase());
      props[propName] = value;
      // Also keep original name for backwards compatibility
      if (name.includes('-')) {
        props[name] = value;
      }
    }

    return props;
  }

  /**
   * Clear all registered components
   */
  static clear() {
    this.components = {};
    if (this.config.debug) {
      console.log('[NanoComponents] All components cleared');
    }
  }

  /**
   * Get list of registered component names
   * @returns {string[]} Array of component names
   */
  static list() {
    return Object.keys(this.components);
  }

  /**
   * Check if a component is registered
   * @param {string} name - Component name
   * @returns {boolean}
   */
  static has(name) {
    return name in this.components;
  }

  /**
   * Get component template
   * @param {string} name - Component name
   * @returns {string|null} Component template or null if not found
   */
  static get(name) {
    return this.components[name] || null;
  }
}

// Auto-register components on DOMContentLoaded
if (typeof document !== 'undefined') {
  document.addEventListener('DOMContentLoaded', () => {
    NanoComponents.registerAll();
  });
}

// Export for use in modules
if (typeof module !== 'undefined' && module.exports) {
  module.exports = NanoComponents;
}
