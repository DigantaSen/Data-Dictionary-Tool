class DataDictionaryTool {
    constructor() {
        this.database = null;
        this.tables = [];
        this.relationships = [];
        this.currentInputFormat = 'json';
        
        this.initializeEventListeners();
        this.setupTabSystem();
    }
    
    initializeEventListeners() {
        document.querySelectorAll('.tab-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                this.switchInputTab(e.target.dataset.tab);
            });
        });
        
        document.querySelectorAll('.output-tab-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                this.switchOutputTab(e.target.dataset.tab);
            });
        });

        document.getElementById('parseSchema').addEventListener('click', () => {
            this.parseSchema();
        });
        
        document.getElementById('loadSample').addEventListener('click', () => {
            this.loadSampleData();
        });
        
        document.getElementById('clearInput').addEventListener('click', () => {
            this.clearInput();
        });

        document.getElementById('exportHTML').addEventListener('click', () => {
            this.exportToHTML();
        });
        
        document.getElementById('exportPDF').addEventListener('click', () => {
            this.exportToPDF();
        });
        
        document.getElementById('generateReport').addEventListener('click', () => {
            this.generateFullReport();
        });
        
        // Error dismissal
        document.getElementById('dismissError').addEventListener('click', () => {
            this.hideError();
        });
    }

    setupTabSystem() {
        // Input tabs
        this.switchInputTab('json');
        
        // Output tabs
        this.switchOutputTab('diagram');
    }
    
    switchInputTab(tabName) {
        this.currentInputFormat = tabName;
        
        // Update tab buttons
        document.querySelectorAll('.tab-btn').forEach(btn => {
            btn.classList.remove('active');
        });
        document.querySelector(`[data-tab="${tabName}"]`).classList.add('active');
        
        // Update tab panes
        document.querySelectorAll('.tab-pane').forEach(pane => {
            pane.classList.remove('active');
        });
        document.getElementById(`${tabName}-tab`).classList.add('active');
    }
    
    switchOutputTab(tabName) {
        // Update tab buttons
        document.querySelectorAll('.output-tab-btn').forEach(btn => {
            btn.classList.remove('active');
        });
        document.querySelector(`[data-tab="${tabName}"]`).classList.add('active');
        
        // Update output panes
        document.querySelectorAll('.output-pane').forEach(pane => {
            pane.classList.remove('active');
        });
        document.getElementById(`${tabName}-pane`).classList.add('active');
    }

    parseSchema() {
        try {
            let inputText = '';
            
            switch (this.currentInputFormat) {
                case 'json':
                    inputText = document.getElementById('jsonInput').value.trim();
                    this.parseJSON(inputText);
                    break;
                case 'xml':
                    inputText = document.getElementById('xmlInput').value.trim();
                    this.parseXML(inputText);
                    break;
                case 'sql':
                    inputText = document.getElementById('sqlInput').value.trim();
                    this.parseSQL(inputText);
                    break;
                default:
                    throw new Error('Invalid input format selected');
            }
            
            if (inputText === '') {
                throw new Error('Please provide input data to parse');
            }
            
            // Generate all outputs
            this.generateDiagram();
            this.generateDataDictionary();
            this.generateGlossary();
            
            // Show output section
            document.getElementById('outputSection').style.display = 'block';
            this.hideError();
            
            // Scroll to output
            document.getElementById('outputSection').scrollIntoView({ behavior: 'smooth' });
            
        } catch (error) {
            this.showError(error.message);
        }
    }
    
    parseJSON(jsonText) {
        try {
            const data = JSON.parse(jsonText);
            
            this.database = data.database || 'Unknown Database';
            this.tables = data.tables || [];
            this.relationships = data.relationships || [];
            
            this.validateParsedData();
        } catch (error) {
            throw new Error(`JSON parsing error: ${error.message}`);
        }
    }
    
    parseXML(xmlText) {
        try {
            const parser = new DOMParser();
            const xmlDoc = parser.parseFromString(xmlText, 'text/xml');
            
            // Check for parsing errors
            const parserError = xmlDoc.querySelector('parsererror');
            if (parserError) {
                throw new Error('Invalid XML format');
            }
            
            const databaseElement = xmlDoc.querySelector('database');
            if (!databaseElement) {
                throw new Error('Root database element not found');
            }
            
            this.database = databaseElement.getAttribute('name') || 'Unknown Database';
            this.tables = [];
            this.relationships = [];
            
            // Parse tables
            const tableElements = xmlDoc.querySelectorAll('table');
            tableElements.forEach(tableEl => {
                const table = {
                    name: tableEl.getAttribute('name'),
                    description: tableEl.getAttribute('description') || '',
                    columns: []
                };
                
                const columnElements = tableEl.querySelectorAll('column');
                columnElements.forEach(colEl => {
                    const constraints = colEl.getAttribute('constraints');
                    table.columns.push({
                        name: colEl.getAttribute('name'),
                        type: colEl.getAttribute('type'),
                        constraints: constraints ? constraints.split(',').map(c => c.trim()) : [],
                        description: colEl.getAttribute('description') || ''
                    });
                });
                
                this.tables.push(table);
            });
            
            // Parse relationships
            const relationshipElements = xmlDoc.querySelectorAll('relationship');
            relationshipElements.forEach(relEl => {
                this.relationships.push({
                    type: relEl.getAttribute('type'),
                    from_table: relEl.getAttribute('from_table'),
                    from_column: relEl.getAttribute('from_column'),
                    to_table: relEl.getAttribute('to_table'),
                    to_column: relEl.getAttribute('to_column')
                });
            });
            
            this.validateParsedData();
        } catch (error) {
            throw new Error(`XML parsing error: ${error.message}`);
        }
    }
    
    parseSQL(sqlText) {
        try {
            this.database = 'Parsed from SQL DDL';
            this.tables = [];
            this.relationships = [];
            
            // Clean up SQL text - remove comments and normalize whitespace
            let cleanSql = sqlText
                .replace(/--.*$/gm, '') // Remove single-line comments
                .replace(/\/\*[\s\S]*?\*\//g, '') // Remove multi-line comments
                .replace(/\s+/g, ' ') // Normalize whitespace
                .trim();
            
            // Split SQL statements more carefully
            const statements = cleanSql.split(';')
                .map(s => s.trim())
                .filter(s => s && s.length > 0);
            
            statements.forEach(statement => {
                const upperStatement = statement.toUpperCase();
                if (upperStatement.includes('CREATE TABLE')) {
                    this.parseCreateTableStatement(statement);
                }
            });
            
            this.validateParsedData();
        } catch (error) {
            throw new Error(`SQL parsing error: ${error.message}`);
        }
    }
    

    parseCreateTableStatement(statement) {
        // More robust SQL parsing - extract table name and columns
        const tableMatch = statement.match(/CREATE\s+TABLE\s+([`\w]+)\s*\(/i);
        if (!tableMatch) {
            console.warn('Could not extract table name from:', statement.substring(0, 100));
            return;
        }
        
        const tableName = tableMatch[1].replace(/[`]/g, ''); // Remove backticks if present
        const table = {
            name: tableName,
            description: `Table: ${tableName}`,
            columns: []
        };
        
        // Extract column definitions more carefully
        const openParen = statement.indexOf('(');
        const closeParen = statement.lastIndexOf(')');
        
        if (openParen === -1 || closeParen === -1) {
            console.warn('Could not find column definitions in:', statement.substring(0, 100));
            return;
        }
        
        const columnSection = statement.substring(openParen + 1, closeParen);
        
        // Split by comma, but be careful about commas inside parentheses (like ENUM values)
        const columnLines = this.smartSplit(columnSection, ',');
        
        columnLines.forEach(line => {
            const trimmedLine = line.trim();
            if (!trimmedLine) return;
            
            const upperLine = trimmedLine.toUpperCase();
            
            if (upperLine.includes('FOREIGN KEY')) {
                // Parse foreign key constraint
                const fkMatch = trimmedLine.match(/FOREIGN\s+KEY\s*\(([`\w]+)\)\s*REFERENCES\s+([`\w]+)\s*\(([`\w]+)\)/i);
                if (fkMatch) {
                    this.relationships.push({
                        type: 'foreign_key',
                        from_table: tableName,
                        from_column: fkMatch[1].replace(/[`]/g, ''),
                        to_table: fkMatch[2].replace(/[`]/g, ''),
                        to_column: fkMatch[3].replace(/[`]/g, '')
                    });
                }
            } else if (!upperLine.startsWith('PRIMARY KEY') && !upperLine.startsWith('UNIQUE') && !upperLine.startsWith('KEY') && !upperLine.startsWith('INDEX')) {
                // This should be a column definition
                this.parseColumnDefinition(trimmedLine, table);
            }
        });
        
        if (table.columns.length > 0) {
            this.tables.push(table);
        } else {
            console.warn('No columns found for table:', tableName);
        }
    }
    
    smartSplit(str, delimiter) {
        const result = [];
        let current = '';
        let parenCount = 0;
        let inQuotes = false;
        let quoteChar = '';
        
        for (let i = 0; i < str.length; i++) {
            const char = str[i];
            
            if (!inQuotes && (char === '"' || char === "'")) {
                inQuotes = true;
                quoteChar = char;
            } else if (inQuotes && char === quoteChar) {
                inQuotes = false;
                quoteChar = '';
            } else if (!inQuotes && char === '(') {
                parenCount++;
            } else if (!inQuotes && char === ')') {
                parenCount--;
            } else if (!inQuotes && parenCount === 0 && char === delimiter) {
                result.push(current.trim());
                current = '';
                continue;
            }
            
            current += char;
        }
        
        if (current.trim()) {
            result.push(current.trim());
        }
        
        return result;
    }
    
    parseColumnDefinition(columnLine, table) {
        // Remove backticks and normalize
        const line = columnLine.replace(/[`]/g, '').trim();
        const parts = line.split(/\s+/);
        
        if (parts.length < 2) {
            console.warn('Invalid column definition:', line);
            return;
        }
        
        const columnName = parts[0];
        let dataType = parts[1];
        const constraints = [];
        
        // Handle complex data types (like ENUM with values)
        if (dataType.toUpperCase() === 'ENUM' && line.includes('(')) {
            const enumMatch = line.match(/ENUM\s*\([^)]+\)/i);
            if (enumMatch) {
                dataType = enumMatch[0];
            }
        } else if (line.includes('(')) {
            // Handle data types with size like VARCHAR(255)
            const typeMatch = line.match(/\w+\s*\([^)]+\)/);
            if (typeMatch) {
                dataType = typeMatch[0];
            }
        }
        
        // Check for constraints
        const upperLine = line.toUpperCase();
        if (upperLine.includes('PRIMARY KEY')) constraints.push('PRIMARY KEY');
        if (upperLine.includes('NOT NULL')) constraints.push('NOT NULL');
        if (upperLine.includes('UNIQUE')) constraints.push('UNIQUE');
        if (upperLine.includes('AUTO_INCREMENT')) constraints.push('AUTO_INCREMENT');
        if (upperLine.includes('DEFAULT')) {
            const defaultMatch = line.match(/DEFAULT\s+([^\s,]+)/i);
            if (defaultMatch) {
                constraints.push(`DEFAULT ${defaultMatch[1]}`);
            }
        }
        
        table.columns.push({
            name: columnName,
            type: dataType,
            constraints: constraints,
            description: `Column: ${columnName}`
        });
    }
    
    validateParsedData() {
        if (!this.tables || this.tables.length === 0) {
            throw new Error('No tables found in the schema');
        }
        
        // Validate table structure
        this.tables.forEach((table, index) => {
            if (!table.name) {
                throw new Error(`Table at index ${index} is missing a name`);
            }
            
            if (!table.columns || table.columns.length === 0) {
                throw new Error(`Table '${table.name}' has no columns defined`);
            }
            
            table.columns.forEach((column, colIndex) => {
                if (!column.name || !column.type) {
                    throw new Error(`Column at index ${colIndex} in table '${table.name}' is missing name or type`);
                }
            });
        });
    }
    

    generateDiagram() {
        const diagramContainer = document.getElementById('relationshipDiagram');
        diagramContainer.innerHTML = '';
        
        if (this.tables.length === 0) {
            diagramContainer.innerHTML = '<div class="diagram-placeholder">No tables to display</div>';
            return;
        }
        
        // Create table nodes with dynamic responsive positioning
        const tableNodes = [];
        
        // Calculate optimal dynamic grid layout
        const gridLayout = this.calculateOptimalGrid(this.tables.length);
        
        // Extract layout parameters
        const { rows, cols, nodeWidth, nodeHeight, spacing, isResponsive } = gridLayout;
        
        // Calculate dynamic node height based on content
        const baseNodeHeight = Math.max(nodeHeight, 150 + this.getMaxColumns() * 30);
        
        // Position tables using the dynamic grid
        this.tables.forEach((table, index) => {
            const row = Math.floor(index / cols);
            const col = index % cols;
            
            // Dynamic positioning with responsive spacing
            const x = col * (nodeWidth + spacing) + spacing;
            const y = row * (baseNodeHeight + spacing) + spacing;
            
            // Create table node with adaptive sizing
            const tableNode = this.createTableNode(table, x, y, nodeWidth, baseNodeHeight, isResponsive);
            diagramContainer.appendChild(tableNode);
            
            tableNodes.push({
                element: tableNode,
                table: table,
                x: x,
                y: y,
                width: nodeWidth,
                height: this.calculateNodeHeight(table, baseNodeHeight)
            });
        });
        
        // Draw relationship lines
        this.drawRelationshipLines(diagramContainer, tableNodes);
        
        // Set responsive container size with proper overflow handling
        const containerWidth = Math.max(800, cols * (nodeWidth + spacing) + spacing);
        const containerHeight = Math.max(500, rows * (baseNodeHeight + spacing) + spacing);
        
        diagramContainer.style.position = 'relative';
        diagramContainer.style.width = `${containerWidth}px`;
        diagramContainer.style.height = `${containerHeight}px`;
        diagramContainer.style.minHeight = isResponsive ? '400px' : '600px';
        diagramContainer.style.overflow = 'auto'; // Enable scrolling for large diagrams
        diagramContainer.style.maxHeight = '80vh'; // Prevent diagrams from being too tall
        
        // Add responsive class for CSS targeting
        if (isResponsive) {
            diagramContainer.classList.add('responsive-diagram');
        } else {
            diagramContainer.classList.remove('responsive-diagram');
        }
    }
    

    calculateOptimalGrid(itemCount) {
        // Get container dimensions for responsive calculation
        const container = document.getElementById('relationshipDiagram');
        const containerWidth = container ? container.clientWidth || 1200 : 1200;
        const containerHeight = window.innerHeight * 0.7; // Use 70% of viewport height
        
        // Base node dimensions
        const baseNodeWidth = 280;
        const baseNodeHeight = 200;
        const minSpacing = 20;
        const preferredSpacing = 60;
        
        // Calculate how many columns can fit with preferred spacing
        const maxColsWithPreferredSpacing = Math.floor(
            (containerWidth - 2 * preferredSpacing) / (baseNodeWidth + preferredSpacing)
        ) || 1;
        
        // Calculate how many columns can fit with minimum spacing
        const maxColsWithMinSpacing = Math.floor(
            (containerWidth - 2 * minSpacing) / (baseNodeWidth + minSpacing)
        ) || 1;
        
        let optimalGrid;
        
        if (itemCount <= 1) {
            optimalGrid = { rows: 1, cols: 1 };
        } else if (itemCount <= 2) {
            const canFit2Cols = maxColsWithPreferredSpacing >= 2;
            optimalGrid = { rows: canFit2Cols ? 1 : 2, cols: canFit2Cols ? 2 : 1 };
        } else if (itemCount <= 4) {
            if (maxColsWithPreferredSpacing >= 2) {
                optimalGrid = { rows: 2, cols: 2 };
            } else {
                optimalGrid = { rows: 4, cols: 1 };
            }
        } else if (itemCount <= 6) {
            if (maxColsWithPreferredSpacing >= 3) {
                optimalGrid = { rows: 2, cols: 3 };
            } else if (maxColsWithPreferredSpacing >= 2) {
                optimalGrid = { rows: 3, cols: 2 };
            } else {
                optimalGrid = { rows: 6, cols: 1 };
            }
        } else if (itemCount <= 9) {
            if (maxColsWithPreferredSpacing >= 3) {
                optimalGrid = { rows: 3, cols: 3 };
            } else if (maxColsWithPreferredSpacing >= 2) {
                optimalGrid = { rows: Math.ceil(itemCount / 2), cols: 2 };
            } else {
                optimalGrid = { rows: itemCount, cols: 1 };
            }
        } else {
            // For larger datasets, use adaptive calculation
            const targetAspectRatio = 1.3; // Slightly wider than tall
            const idealCols = Math.ceil(Math.sqrt(itemCount * targetAspectRatio));
            
            // Ensure we can fit at least with minimum spacing
            const maxPossibleCols = Math.min(idealCols, maxColsWithMinSpacing);
            const actualCols = Math.max(1, Math.min(maxPossibleCols, maxColsWithPreferredSpacing));
            const actualRows = Math.ceil(itemCount / actualCols);
            
            optimalGrid = { rows: actualRows, cols: actualCols };
        }
        
        // Calculate actual spacing and dimensions
        const actualSpacing = Math.max(
            minSpacing,
            Math.min(
                preferredSpacing,
                (containerWidth - optimalGrid.cols * baseNodeWidth) / (optimalGrid.cols + 1)
            )
        );
        
        // Adaptive node sizing for small screens
        let adaptiveNodeWidth = baseNodeWidth;
        let adaptiveNodeHeight = baseNodeHeight;
        
        if (containerWidth < 768) { // Mobile breakpoint
            adaptiveNodeWidth = Math.max(240, containerWidth * 0.85 / optimalGrid.cols);
            adaptiveNodeHeight = Math.max(180, adaptiveNodeWidth * 0.75);
        } else if (containerWidth < 1024) { // Tablet breakpoint
            adaptiveNodeWidth = Math.max(260, (containerWidth - (optimalGrid.cols + 1) * actualSpacing) / optimalGrid.cols);
            adaptiveNodeHeight = Math.max(190, adaptiveNodeWidth * 0.7);
        }
        
        return {
            rows: optimalGrid.rows,
            cols: optimalGrid.cols,
            nodeWidth: Math.floor(adaptiveNodeWidth),
            nodeHeight: Math.floor(adaptiveNodeHeight),
            spacing: Math.floor(actualSpacing),
            containerWidth: containerWidth,
            isResponsive: containerWidth < 1024
        };
    }
    

    getMaxColumns() {
        return Math.max(...this.tables.map(table => table.columns.length));
    }
    
    calculateNodeHeight(table, baseHeight = null, isResponsive = false) {
        if (baseHeight) {
            return baseHeight;
        }
        
        const headerHeight = isResponsive ? 45 : 55;
        const columnHeight = isResponsive ? 32 : 38;
        const paddingTop = isResponsive ? 12 : 18;
        const paddingBottom = isResponsive ? 12 : 18;
        
        // Always show all columns - no arbitrary limits
        const actualColumnCount = table.columns.length;
        const baseCalculation = headerHeight + (actualColumnCount * columnHeight) + paddingTop + paddingBottom;
        
        // Add extra height for tables with complex data types
        const hasComplexTypes = table.columns.some(col => 
            col.type.includes('ENUM') || col.type.length > 25 || 
            (col.constraints && col.constraints.length > 2)
        );
        
        const complexTypeBonus = hasComplexTypes ? (isResponsive ? 20 : 30) : 0;
        
        // Set reasonable height constraints with consistent behavior
        const minHeight = isResponsive ? 200 : 220;
        const maxHeight = isResponsive ? 380 : 420; // Consistent max heights
        
        const calculatedHeight = Math.max(minHeight, baseCalculation + complexTypeBonus);
        return Math.min(calculatedHeight, maxHeight);
    }

    createTableNode(table, x, y, width = 280, baseHeight = null, isResponsive = false) {
        const node = document.createElement('div');
        node.className = `table-node ${isResponsive ? 'responsive-node' : ''}`;
        node.style.left = `${x}px`;
        node.style.top = `${y}px`;
        node.style.width = `${width}px`;
        
        // Dynamic height calculation with responsive considerations
        const calculatedHeight = baseHeight || this.calculateNodeHeight(table, null, isResponsive);
        node.style.height = `${calculatedHeight}px`;
        node.style.maxHeight = isResponsive ? '400px' : `${Math.max(calculatedHeight, 600)}px`;
        
        // Add responsive overflow handling
        if (isResponsive && table.columns.length > 8) {
            node.style.overflowY = 'auto';
        }
        
        const header = document.createElement('div');
        header.className = 'table-header';
        header.textContent = table.name.toUpperCase();
        header.title = table.description || `Table: ${table.name}`; // Enhanced tooltip
        node.appendChild(header);
        
        const columnsContainer = document.createElement('div');
        columnsContainer.className = 'table-columns';
        
        // Process each column with improved content handling
        table.columns.forEach((column, index) => {
            const columnItem = document.createElement('div');
            columnItem.className = 'column-item';
            columnItem.setAttribute('data-column-index', index);
            
            // Create column name with proper constraint indicators
            const columnName = document.createElement('div');
            columnName.className = 'column-name';
            
            let displayName = column.name;
            let iconPrefix = '';
            
            // Add constraint styling with proper icons
            const isPrimaryKey = column.constraints && column.constraints.some(c => 
                c.toLowerCase().includes('primary'));
            const isForeignKey = this.relationships.some(rel => 
                rel.from_table === table.name && rel.from_column === column.name);
            
            if (isPrimaryKey) {
                columnName.classList.add('primary-key');
                iconPrefix = '🔑 ';
            } else if (isForeignKey) {
                columnName.classList.add('foreign-key');
                iconPrefix = '🔗 ';
            }
            
            columnName.innerHTML = `${iconPrefix}<span class="column-name-text">${displayName}</span>`;
            columnName.title = `${column.description || displayName} - Click for details`;
            
            // Create column type with proper formatting
            const columnType = document.createElement('div');
            columnType.className = 'column-type';
            
            // Handle long data types properly (especially ENUM)
            let displayType = column.type;
            if (displayType.length > 20) {
                // For long types like ENUM, show abbreviated version with tooltip
                if (displayType.startsWith('ENUM')) {
                    const enumValues = displayType.match(/ENUM\s*\(([^)]+)\)/i);
                    if (enumValues) {
                        const values = enumValues[1].split(',').map(v => v.trim().replace(/'/g, ''));
                        displayType = `ENUM(${values.length} values)`;
                        columnType.title = `ENUM values: ${values.join(', ')}`;
                    }
                } else {
                    displayType = displayType.substring(0, 15) + '...';
                    columnType.title = column.type;
                }
            }
            
            columnType.textContent = displayType;
            
            // Create constraints indicator
            const constraintsDiv = document.createElement('div');
            constraintsDiv.className = 'column-constraints';
            if (column.constraints && column.constraints.length > 0) {
                const constraintText = column.constraints
                    .filter(c => !c.toLowerCase().includes('primary') && !c.toLowerCase().includes('foreign'))
                    .join(', ');
                if (constraintText) {
                    constraintsDiv.textContent = constraintText;
                    constraintsDiv.title = `Constraints: ${constraintText}`;
                }
            }
            
            // Assemble the column item
            const columnContent = document.createElement('div');
            columnContent.className = 'column-content';
            columnContent.appendChild(columnName);
            columnContent.appendChild(columnType);
            if (constraintsDiv.textContent) {
                columnContent.appendChild(constraintsDiv);
            }
            
            columnItem.appendChild(columnContent);
            columnsContainer.appendChild(columnItem);
        });
        
        node.appendChild(columnsContainer);
        
        // Calculate if scrolling is needed more accurately
        const headerHeight = isResponsive ? 45 : 55;
        const columnItemHeight = isResponsive ? 36 : 40; // Actual height including padding
        const containerPadding = 24; // 12px top + 12px bottom
        
        const actualContentHeight = (table.columns.length * columnItemHeight) + containerPadding;
        const availableHeight = calculatedHeight - headerHeight;
        
        // Only add scrolling if content actually exceeds available space
        if (actualContentHeight > availableHeight) {
            const maxColumnsHeight = availableHeight - 10; // Small buffer
            columnsContainer.style.maxHeight = `${maxColumnsHeight}px`;
            columnsContainer.style.overflowY = 'auto';
            columnsContainer.classList.add('scrollable-columns');
            node.classList.add('has-scroll');
        } else {
            // Content fits without scrolling
            columnsContainer.style.overflowY = 'visible';
            columnsContainer.style.maxHeight = 'auto';
            columnsContainer.classList.remove('scrollable-columns');
            node.classList.remove('has-scroll');
        }
        
        return node;
    }

    drawRelationshipLines(container, tableNodes) {
        this.relationships.forEach(relationship => {
            const fromNode = tableNodes.find(node => node.table.name === relationship.from_table);
            const toNode = tableNodes.find(node => node.table.name === relationship.to_table);
            
            if (fromNode && toNode) {
                this.drawLine(container, fromNode, toNode);
            }
        });
    }
    

    drawLine(container, fromNode, toNode) {
        // Use actual node dimensions for accurate connection points
        const fromNodeWidth = fromNode.width || 280;
        const fromNodeHeight = fromNode.height || 200;
        const toNodeWidth = toNode.width || 280;
        const toNodeHeight = toNode.height || 200;
        
        // Calculate precise connection points based on node centers and closest edges
        const fromCenterX = fromNode.x + fromNodeWidth / 2;
        const fromCenterY = fromNode.y + fromNodeHeight / 2;
        const toCenterX = toNode.x + toNodeWidth / 2;
        const toCenterY = toNode.y + toNodeHeight / 2;
        
        // Calculate the angle from center to center
        const centerAngle = Math.atan2(toCenterY - fromCenterY, toCenterX - fromCenterX);
        const centerDistance = Math.sqrt(
            Math.pow(toCenterX - fromCenterX, 2) + Math.pow(toCenterY - fromCenterY, 2)
        );
        
        // Determine connection points on the edges of the rectangles
        let fromX, fromY, toX, toY;
        
        // Calculate from point (where line exits the source node)
        const fromDistanceToEdge = Math.min(
            fromNodeWidth / 2 / Math.abs(Math.cos(centerAngle)),
            fromNodeHeight / 2 / Math.abs(Math.sin(centerAngle))
        );
        fromX = fromCenterX + Math.cos(centerAngle) * fromDistanceToEdge;
        fromY = fromCenterY + Math.sin(centerAngle) * fromDistanceToEdge;
        
        // Calculate to point (where line enters the target node)
        const toDistanceToEdge = Math.min(
            toNodeWidth / 2 / Math.abs(Math.cos(centerAngle + Math.PI)),
            toNodeHeight / 2 / Math.abs(Math.sin(centerAngle + Math.PI))
        );
        toX = toCenterX + Math.cos(centerAngle + Math.PI) * toDistanceToEdge;
        toY = toCenterY + Math.sin(centerAngle + Math.PI) * toDistanceToEdge;
        
        // Create the relationship line
        const line = document.createElement('div');
        line.className = 'relationship-line';
        
        const deltaX = toX - fromX;
        const deltaY = toY - fromY;
        const distance = Math.sqrt(deltaX * deltaX + deltaY * deltaY);
        const angle = Math.atan2(deltaY, deltaX) * 180 / Math.PI;
        
        line.style.width = `${distance}px`;
        line.style.height = '2px';
        line.style.left = `${fromX}px`;
        line.style.top = `${fromY}px`;
        line.style.transformOrigin = '0 50%';
        line.style.transform = `rotate(${angle}deg)`;
        line.style.backgroundColor = '#2980b9';
        line.style.position = 'absolute';
        line.style.zIndex = '1';
        line.style.pointerEvents = 'none';
        
        container.appendChild(line);
        
        // Add arrow at the exact end point with proper positioning
        const arrow = document.createElement('div');
        arrow.className = 'relationship-arrow';
        arrow.style.position = 'absolute';
        
        // Position arrow exactly at the connection point
        arrow.style.left = `${toX}px`;
        arrow.style.top = `${toY}px`;
        arrow.style.width = '0';
        arrow.style.height = '0';
        
        // Create arrow pointing in the direction of the line
        const arrowSize = 8;
        const arrowHalfSize = arrowSize / 2;
        
        // Calculate arrow direction based on line angle
        const normalizedAngle = ((angle % 360) + 360) % 360;
        
        if (normalizedAngle >= 315 || normalizedAngle < 45) {
            // Pointing right
            arrow.style.borderLeft = `${arrowSize}px solid #2980b9`;
            arrow.style.borderTop = `${arrowHalfSize}px solid transparent`;
            arrow.style.borderBottom = `${arrowHalfSize}px solid transparent`;
            arrow.style.transform = `translate(-${arrowSize}px, -${arrowHalfSize}px)`;
        } else if (normalizedAngle >= 45 && normalizedAngle < 135) {
            // Pointing down
            arrow.style.borderTop = `${arrowSize}px solid #2980b9`;
            arrow.style.borderLeft = `${arrowHalfSize}px solid transparent`;
            arrow.style.borderRight = `${arrowHalfSize}px solid transparent`;
            arrow.style.transform = `translate(-${arrowHalfSize}px, -${arrowSize}px)`;
        } else if (normalizedAngle >= 135 && normalizedAngle < 225) {
            // Pointing left
            arrow.style.borderRight = `${arrowSize}px solid #2980b9`;
            arrow.style.borderTop = `${arrowHalfSize}px solid transparent`;
            arrow.style.borderBottom = `${arrowHalfSize}px solid transparent`;
            arrow.style.transform = `translate(0px, -${arrowHalfSize}px)`;
        } else {
            // Pointing up
            arrow.style.borderBottom = `${arrowSize}px solid #2980b9`;
            arrow.style.borderLeft = `${arrowHalfSize}px solid transparent`;
            arrow.style.borderRight = `${arrowHalfSize}px solid transparent`;
            arrow.style.transform = `translate(-${arrowHalfSize}px, 0px)`;
        }
        
        arrow.style.zIndex = '2';
        arrow.style.pointerEvents = 'none';
        
        container.appendChild(arrow);
        
        // Add relationship label at the midpoint of the line
        const label = document.createElement('div');
        label.className = 'relationship-label';
        label.style.position = 'absolute';
        
        // Position at the exact midpoint of the line
        const midX = fromX + deltaX / 2;
        const midY = fromY + deltaY / 2;
        
        label.style.left = `${midX - 10}px`;
        label.style.top = `${midY - 10}px`;
        label.style.background = 'rgba(255, 255, 255, 0.95)';
        label.style.border = '1px solid #2980b9';
        label.style.borderRadius = '4px';
        label.style.padding = '2px 5px';
        label.style.fontSize = '10px';
        label.style.color = '#2980b9';
        label.style.fontWeight = '600';
        label.style.zIndex = '3';
        label.style.boxShadow = '0 1px 3px rgba(0,0,0,0.1)';
        label.style.pointerEvents = 'none';
        label.style.textAlign = 'center';
        label.style.lineHeight = '1';
        label.textContent = 'FK';
        
        container.appendChild(label);
    }
    
    generateDataDictionary() {
        const dictionaryContainer = document.getElementById('dataDictionary');
        dictionaryContainer.innerHTML = '';
        
        if (this.tables.length === 0) {
            dictionaryContainer.innerHTML = '<div class="diagram-placeholder">No data to display</div>';
            return;
        }
        
        // Database overview
        const overviewSection = document.createElement('div');
        overviewSection.className = 'table-section';
        overviewSection.innerHTML = `
            <h4>Database Overview</h4>
            <div class="table-description">
                <strong>Database Name:</strong> ${this.database}<br>
                <strong>Total Tables:</strong> ${this.tables.length}<br>
                <strong>Total Relationships:</strong> ${this.relationships.length}<br>
                <strong>Generated:</strong> ${new Date().toLocaleString()}
            </div>
        `;
        dictionaryContainer.appendChild(overviewSection);
        
        // Table details
        this.tables.forEach(table => {
            const tableSection = document.createElement('div');
            tableSection.className = 'table-section';
            
            const tableHTML = `
                <h4>Table: ${table.name}</h4>
                <div class="table-description">${table.description || 'No description available'}</div>
                <table class="dictionary-table">
                    <thead>
                        <tr>
                            <th>Column Name</th>
                            <th>Data Type</th>
                            <th>Constraints</th>
                            <th>Description</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${table.columns.map(column => `
                            <tr>
                                <td><strong>${column.name}</strong></td>
                                <td><code>${column.type}</code></td>
                                <td>${this.formatConstraints(column.constraints || [])}</td>
                                <td>${column.description || 'No description available'}</td>
                            </tr>
                        `).join('')}
                    </tbody>
                </table>
            `;
            
            tableSection.innerHTML = tableHTML;
            dictionaryContainer.appendChild(tableSection);
            
            // Add relationships for this table
            const relationships = this.relationships.filter(rel => 
                rel.from_table === table.name || rel.to_table === table.name);
            
            if (relationships.length > 0) {
                const relationshipSection = document.createElement('div');
                relationshipSection.innerHTML = `
                    <h5 style="color: #3498db; margin: 15px 0 10px 0;">Relationships</h5>
                    <ul style="margin-left: 20px;">
                        ${relationships.map(rel => `
                            <li style="margin-bottom: 5px;">
                                ${rel.from_table === table.name ? 
                                    `<strong>${rel.from_column}</strong> references <strong>${rel.to_table}.${rel.to_column}</strong>` :
                                    `<strong>${rel.from_table}.${rel.from_column}</strong> references <strong>${rel.to_column}</strong>`
                                }
                            </li>
                        `).join('')}
                    </ul>
                `;
                tableSection.appendChild(relationshipSection);
            }
        });
    }
    
    formatConstraints(constraints) {
        if (!constraints || constraints.length === 0) {
            return '<span style="color: #7f8c8d; font-style: italic;">None</span>';
        }
        
        return constraints.map(constraint => {
            const className = this.getConstraintClass(constraint);
            return `<span class="constraint-badge ${className}">${constraint}</span>`;
        }).join(' ');
    }

    getConstraintClass(constraint) {
        const upperConstraint = constraint.toUpperCase();
        
        if (upperConstraint.includes('PRIMARY')) return 'constraint-primary';
        if (upperConstraint.includes('FOREIGN')) return 'constraint-foreign';
        if (upperConstraint.includes('UNIQUE')) return 'constraint-unique';
        if (upperConstraint.includes('NOT NULL')) return 'constraint-not-null';
        
        return 'constraint-primary'; // Default
    }

    generateGlossary() {
        const glossaryContainer = document.getElementById('databaseGlossary');
        glossaryContainer.innerHTML = '';
        
        if (this.tables.length === 0) {
            glossaryContainer.innerHTML = '<div class="diagram-placeholder">No data to display</div>';
            return;
        }
        
        // Collect all terms (tables and columns)
        const terms = [];
        
        // Add tables
        this.tables.forEach(table => {
            terms.push({
                term: table.name,
                type: 'Table',
                description: table.description || 'Database table',
                table: table.name
            });
            
            // Add columns
            table.columns.forEach(column => {
                terms.push({
                    term: `${table.name}.${column.name}`,
                    type: 'Column',
                    description: `${column.description || 'Table column'} (${column.type})`,
                    table: table.name,
                    constraints: column.constraints || []
                });
            });
        });
        
        // Sort alphabetically
        terms.sort((a, b) => a.term.localeCompare(b.term));
        
        // Generate glossary
        const glossaryHTML = `
            <div class="table-section">
                <h4>Database Glossary (${terms.length} terms)</h4>
                <table class="dictionary-table">
                    <thead>
                        <tr>
                            <th>Term</th>
                            <th>Type</th>
                            <th>Table</th>
                            <th>Description</th>
                            <th>Constraints</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${terms.map(term => `
                            <tr>
                                <td><strong>${term.term}</strong></td>
                                <td><span class="constraint-badge constraint-${term.type.toLowerCase()}">${term.type}</span></td>
                                <td>${term.table}</td>
                                <td>${term.description}</td>
                                <td>${this.formatConstraints(term.constraints || [])}</td>
                            </tr>
                        `).join('')}
                    </tbody>
                </table>
            </div>
        `;
        
        glossaryContainer.innerHTML = glossaryHTML;
    }
   
    loadSampleData() {
        const sampleData = {
            database: "E-Commerce Database",
            tables: [
                {
                    name: "customers",
                    description: "Customer information and contact details",
                    columns: [
                        {
                            name: "customer_id",
                            type: "INT",
                            constraints: ["PRIMARY KEY", "AUTO_INCREMENT"],
                            description: "Unique customer identifier"
                        },
                        {
                            name: "first_name",
                            type: "VARCHAR(100)",
                            constraints: ["NOT NULL"],
                            description: "Customer's first name"
                        },
                        {
                            name: "last_name",
                            type: "VARCHAR(100)",
                            constraints: ["NOT NULL"],
                            description: "Customer's last name"
                        },
                        {
                            name: "email",
                            type: "VARCHAR(255)",
                            constraints: ["UNIQUE", "NOT NULL"],
                            description: "Customer's email address"
                        },
                        {
                            name: "phone",
                            type: "VARCHAR(20)",
                            constraints: [],
                            description: "Customer's phone number"
                        },
                        {
                            name: "created_at",
                            type: "TIMESTAMP",
                            constraints: ["DEFAULT CURRENT_TIMESTAMP"],
                            description: "Account creation timestamp"
                        }
                    ]
                },
                {
                    name: "products",
                    description: "Product catalog and inventory information",
                    columns: [
                        {
                            name: "product_id",
                            type: "INT",
                            constraints: ["PRIMARY KEY", "AUTO_INCREMENT"],
                            description: "Unique product identifier"
                        },
                        {
                            name: "product_name",
                            type: "VARCHAR(255)",
                            constraints: ["NOT NULL"],
                            description: "Product name"
                        },
                        {
                            name: "description",
                            type: "TEXT",
                            constraints: [],
                            description: "Product description"
                        },
                        {
                            name: "price",
                            type: "DECIMAL(10,2)",
                            constraints: ["NOT NULL"],
                            description: "Product price"
                        },
                        {
                            name: "stock_quantity",
                            type: "INT",
                            constraints: ["DEFAULT 0"],
                            description: "Available stock quantity"
                        },
                        {
                            name: "category_id",
                            type: "INT",
                            constraints: ["FOREIGN KEY"],
                            description: "Reference to product category"
                        }
                    ]
                },
                {
                    name: "orders",
                    description: "Customer order information",
                    columns: [
                        {
                            name: "order_id",
                            type: "INT",
                            constraints: ["PRIMARY KEY", "AUTO_INCREMENT"],
                            description: "Unique order identifier"
                        },
                        {
                            name: "customer_id",
                            type: "INT",
                            constraints: ["FOREIGN KEY", "NOT NULL"],
                            description: "Reference to customer"
                        },
                        {
                            name: "order_date",
                            type: "DATE",
                            constraints: ["NOT NULL"],
                            description: "Date order was placed"
                        },
                        {
                            name: "total_amount",
                            type: "DECIMAL(10,2)",
                            constraints: ["NOT NULL"],
                            description: "Total order amount"
                        },
                        {
                            name: "status",
                            type: "ENUM('pending','processing','shipped','delivered')",
                            constraints: ["DEFAULT 'pending'"],
                            description: "Order status"
                        }
                    ]
                },
                {
                    name: "order_items",
                    description: "Individual items within orders",
                    columns: [
                        {
                            name: "order_item_id",
                            type: "INT",
                            constraints: ["PRIMARY KEY", "AUTO_INCREMENT"],
                            description: "Unique order item identifier"
                        },
                        {
                            name: "order_id",
                            type: "INT",
                            constraints: ["FOREIGN KEY", "NOT NULL"],
                            description: "Reference to order"
                        },
                        {
                            name: "product_id",
                            type: "INT",
                            constraints: ["FOREIGN KEY", "NOT NULL"],
                            description: "Reference to product"
                        },
                        {
                            name: "quantity",
                            type: "INT",
                            constraints: ["NOT NULL"],
                            description: "Quantity ordered"
                        },
                        {
                            name: "unit_price",
                            type: "DECIMAL(10,2)",
                            constraints: ["NOT NULL"],
                            description: "Price per unit at time of order"
                        }
                    ]
                }
            ],
            relationships: [
                {
                    type: "foreign_key",
                    from_table: "orders",
                    from_column: "customer_id",
                    to_table: "customers",
                    to_column: "customer_id"
                },
                {
                    type: "foreign_key",
                    from_table: "order_items",
                    from_column: "order_id",
                    to_table: "orders",
                    to_column: "order_id"
                },
                {
                    type: "foreign_key",
                    from_table: "order_items",
                    from_column: "product_id",
                    to_table: "products",
                    to_column: "product_id"
                }
            ]
        };
        
        // Load into current format
        if (this.currentInputFormat === 'json') {
            document.getElementById('jsonInput').value = JSON.stringify(sampleData, null, 2);
        } else if (this.currentInputFormat === 'xml') {
            document.getElementById('xmlInput').value = this.convertToXML(sampleData);
        } else if (this.currentInputFormat === 'sql') {
            document.getElementById('sqlInput').value = this.convertToSQL(sampleData);
        }
        
        // Automatically parse the loaded sample data for immediate preview
        setTimeout(() => {
            this.parseSchema();
        }, 100);
    }
    
    convertToXML(data) {
        let xml = `<database name="${data.database}">\n  <tables>\n`;
        
        data.tables.forEach(table => {
            xml += `    <table name="${table.name}" description="${table.description}">\n      <columns>\n`;
            
            table.columns.forEach(column => {
                const constraints = column.constraints.join(',');
                xml += `        <column name="${column.name}" type="${column.type}" constraints="${constraints}" description="${column.description}" />\n`;
            });
            
            xml += `      </columns>\n    </table>\n`;
        });
        
        xml += `  </tables>\n  <relationships>\n`;
        
        data.relationships.forEach(rel => {
            xml += `    <relationship type="${rel.type}" from_table="${rel.from_table}" from_column="${rel.from_column}" to_table="${rel.to_table}" to_column="${rel.to_column}" />\n`;
        });
        
        xml += `  </relationships>\n</database>`;
        
        return xml;
    }
    

    convertToSQL(data) {
        let sql = `-- ${data.database} Schema\n\n`;
        
        data.tables.forEach(table => {
            sql += `-- ${table.description}\n`;
            sql += `CREATE TABLE ${table.name} (\n`;
            
            const columnDefs = table.columns.map(column => {
                let def = `    ${column.name} ${column.type}`;
                
                if (column.constraints) {
                    column.constraints.forEach(constraint => {
                        if (!constraint.includes('FOREIGN KEY')) {
                            def += ` ${constraint}`;
                        }
                    });
                }
                
                return def;
            });
            
            sql += columnDefs.join(',\n');
            sql += `\n);\n\n`;
        });
        
        // Add foreign key constraints
        data.relationships.forEach(rel => {
            sql += `ALTER TABLE ${rel.from_table} ADD FOREIGN KEY (${rel.from_column}) REFERENCES ${rel.to_table}(${rel.to_column});\n`;
        });
        
        return sql;
    }
    
    clearInput() {
        document.getElementById('jsonInput').value = '';
        document.getElementById('xmlInput').value = '';
        document.getElementById('sqlInput').value = '';
        
        document.getElementById('outputSection').style.display = 'none';
        this.hideError();
    }

    exportToHTML() {
        if (!this.database) {
            this.showError('Please parse a schema first before exporting');
            return;
        }
        
        const htmlContent = this.generateHTMLReport();
        this.downloadFile(htmlContent, `${this.database}_data_dictionary.html`, 'text/html');
    }

    exportToPDF() {
        if (!this.database) {
            this.showError('Please parse a schema first before exporting');
            return;
        }
        
        // Create a temporary div with the content
        const tempDiv = document.createElement('div');
        tempDiv.innerHTML = this.generatePrintableContent();
        tempDiv.style.padding = '20px';
        tempDiv.style.fontFamily = 'Arial, sans-serif';
        
        document.body.appendChild(tempDiv);
        
        html2canvas(tempDiv).then(canvas => {
            const { jsPDF } = window.jspdf;
            const pdf = new jsPDF();
            const imgData = canvas.toDataURL('image/png');
            
            const imgWidth = 210;
            const pageHeight = 295;
            const imgHeight = (canvas.height * imgWidth) / canvas.width;
            let heightLeft = imgHeight;
            
            let position = 0;
            
            pdf.addImage(imgData, 'PNG', 0, position, imgWidth, imgHeight);
            heightLeft -= pageHeight;
            
            while (heightLeft >= 0) {
                position = heightLeft - imgHeight;
                pdf.addPage();
                pdf.addImage(imgData, 'PNG', 0, position, imgWidth, imgHeight);
                heightLeft -= pageHeight;
            }
            
            pdf.save(`${this.database}_data_dictionary.pdf`);
            document.body.removeChild(tempDiv);
        });
    }
    
    generateFullReport() {
        if (!this.database) {
            this.showError('Please parse a schema first before generating report');
            return;
        }
        
        const reportContent = this.generateComprehensiveReport();
        this.downloadFile(reportContent, `${this.database}_comprehensive_report.html`, 'text/html');
    }
    

    generateHTMLReport() {
        return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Data Dictionary - ${this.database}</title>
    <style>
        body { font-family: Arial, sans-serif; margin: 40px; line-height: 1.6; }
        h1, h2, h3 { color: #2c3e50; }
        table { width: 100%; border-collapse: collapse; margin: 20px 0; }
        th, td { border: 1px solid #ddd; padding: 12px; text-align: left; }
        th { background-color: #3498db; color: white; }
        .constraint-badge { 
            display: inline-block; padding: 2px 8px; border-radius: 4px; 
            font-size: 0.8em; margin: 2px; background: #ecf0f1; 
        }
    </style>
</head>
<body>
    <h1>Data Dictionary: ${this.database}</h1>
    <p>Generated on: ${new Date().toLocaleString()}</p>
    
    ${this.generatePrintableContent()}
</body>
</html>`;
    }

    generatePrintableContent() {
        let content = `<h2>Database Overview</h2>
        <ul>
            <li><strong>Database:</strong> ${this.database}</li>
            <li><strong>Tables:</strong> ${this.tables.length}</li>
            <li><strong>Relationships:</strong> ${this.relationships.length}</li>
        </ul>`;
        
        this.tables.forEach(table => {
            content += `
                <h3>Table: ${table.name}</h3>
                <p><em>${table.description || 'No description available'}</em></p>
                <table>
                    <thead>
                        <tr>
                            <th>Column</th>
                            <th>Type</th>
                            <th>Constraints</th>
                            <th>Description</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${table.columns.map(column => `
                            <tr>
                                <td><strong>${column.name}</strong></td>
                                <td>${column.type}</td>
                                <td>${(column.constraints || []).join(', ') || 'None'}</td>
                                <td>${column.description || 'No description'}</td>
                            </tr>
                        `).join('')}
                    </tbody>
                </table>
            `;
        });
        
        return content;
    }
    

    generateComprehensiveReport() {
        return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Comprehensive Database Report - ${this.database}</title>
    <style>
        body { font-family: Arial, sans-serif; margin: 40px; line-height: 1.6; }
        h1, h2, h3, h4 { color: #2c3e50; }
        .section { margin: 30px 0; padding: 20px; border: 1px solid #ddd; border-radius: 8px; }
        table { width: 100%; border-collapse: collapse; margin: 20px 0; }
        th, td { border: 1px solid #ddd; padding: 12px; text-align: left; }
        th { background-color: #3498db; color: white; }
        .summary { background: #f8f9fa; padding: 20px; border-radius: 8px; }
        .relationship { background: #e8f5e8; padding: 10px; margin: 5px 0; border-radius: 4px; }
    </style>
</head>
<body>
    <h1>Comprehensive Database Report</h1>
    <h2>${this.database}</h2>
    <p><strong>Generated:</strong> ${new Date().toLocaleString()}</p>
    
    <div class="section summary">
        <h3>Executive Summary</h3>
        <ul>
            <li>Total Tables: ${this.tables.length}</li>
            <li>Total Columns: ${this.tables.reduce((sum, table) => sum + table.columns.length, 0)}</li>
            <li>Total Relationships: ${this.relationships.length}</li>
            <li>Primary Keys: ${this.tables.length}</li>
            <li>Foreign Keys: ${this.relationships.length}</li>
        </ul>
    </div>
    
    <div class="section">
        <h3>Database Schema</h3>
        ${this.generatePrintableContent()}
    </div>
    
    <div class="section">
        <h3>Relationship Analysis</h3>
        ${this.relationships.map(rel => `
            <div class="relationship">
                <strong>${rel.from_table}.${rel.from_column}</strong> → 
                <strong>${rel.to_table}.${rel.to_column}</strong>
                (${rel.type})
            </div>
        `).join('')}
    </div>
    
    <div class="section">
        <h3>Data Integrity Analysis</h3>
        <h4>Primary Keys</h4>
        <ul>
            ${this.tables.map(table => {
                const pkColumns = table.columns.filter(col => 
                    col.constraints && col.constraints.some(c => c.toLowerCase().includes('primary')));
                return `<li><strong>${table.name}:</strong> ${pkColumns.map(col => col.name).join(', ') || 'None defined'}</li>`;
            }).join('')}
        </ul>
        
        <h4>Foreign Key Constraints</h4>
        <ul>
            ${this.relationships.map(rel => 
                `<li><strong>${rel.from_table}.${rel.from_column}</strong> references <strong>${rel.to_table}.${rel.to_column}</strong></li>`
            ).join('')}
        </ul>
    </div>
</body>
</html>`;
    }

    downloadFile(content, filename, mimeType) {
        const blob = new Blob([content], { type: mimeType });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    }
    
    showError(message) {
        document.getElementById('errorMessage').textContent = message;
        document.getElementById('errorSection').style.display = 'block';
        document.getElementById('errorSection').scrollIntoView({ behavior: 'smooth' });
    }
    
    hideError() {
        document.getElementById('errorSection').style.display = 'none';
    }
}

// Initialize the application when DOM is loaded
document.addEventListener('DOMContentLoaded', () => {
    new DataDictionaryTool();
});