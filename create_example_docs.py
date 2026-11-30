import os
import json

# Paths
workspace_dir = '/Users/nigelmorris/Documents/GitHub/blender_to_unity_shader_converter'
examples_dir = os.path.join(workspace_dir, 'blender_to_unity', 'data', 'custom_nodes', 'examples')
json_dir = os.path.join(workspace_dir, 'blender_to_unity', 'data', 'custom_nodes')
docs_dir = os.path.join(workspace_dir, 'blender_to_unity', 'data', 'custom_nodes', 'docs')

# Read the JSON template
template_path = os.path.join(workspace_dir, 'blender_to_unity', 'data', 'custom_node_template.json')
with open(template_path, 'r') as f:
    template_json = f.read()

# Markdown template
markdown_template = '''# ShaderNode{node_name}

## Conversion Type: TODO

## Overview
- **Blender Node**: ShaderNode{node_name}
- **Category**: TODO
- **Compatibility**: TODO%

## Unity Equivalent
- **Primary**: TODO
- **Advanced**: TODO

## Conversion Process

### Step 1: TODO
- **Description**: TODO
- **Blender Input**: TODO
- **Unity Output**: TODO

## Blender to Unity Mapping

| Blender Parameter | Unity Implementation | Compatibility |
|-------------------|---------------------|---------------|
| TODO | TODO | TODO% |

## Visual Graph Layout

```
//
```

## Pseudocode for Conversion Logic

```python
def convert_{node_name_lower}_node(blender_node):
    """
    Converts Blender ShaderNode{node_name} to Unity ShaderGraph.
    TODO - conversion type.
    """
    # TODO
    pass
```

## Compatibility Notes
- TODO

## Limitations
- TODO
'''

# Find all example files
example_files = []
for root, dirs, files in os.walk(examples_dir):
    for file in files:
        if file.endswith('.shadersubgraph') or file.endswith('.shadergraph'):
            full_path = os.path.join(root, file)
            example_files.append(full_path)

print(f"Found {len(example_files)} example files.")

for example_path in example_files:
    # Get relative path from examples_dir
    rel_path = os.path.relpath(example_path, examples_dir)
    # Get base name without extension
    base_name = os.path.splitext(os.path.basename(rel_path))[0]
    node_name = 'ShaderNode' + base_name
    node_name_lower = base_name.lower()  # for function name

    json_file = os.path.join(json_dir, node_name + '.json')
    md_file = os.path.join(docs_dir, node_name + '.md')

    # Create JSON if not exists
    if not os.path.exists(json_file):
        # Replace placeholders in template
        json_content = template_json
        json_content = json_content.replace('{{SOURCE_NODE}}', node_name)
        json_content = json_content.replace('{{CONVERSION_RATE}}', 'TODO')
        json_content = json_content.replace('{{DESCRIPTION}}', 'TODO')
        json_content = json_content.replace('{{CATEGORY}}', 'TODO')
        json_content = json_content.replace('{{SUMMARY}}', 'TODO')
        json_content = json_content.replace('{{UNITY_EQUIVALENT}}', 'TODO')
        json_content = json_content.replace('{{IMPLEMENTATION_NOTES}}', 'TODO')
        json_content = json_content.replace('{{APPROXIMATION}}', 'TODO')
        # Note: we leave the arrays as in the template (they have one placeholder object each)
        with open(json_file, 'w') as f:
            f.write(json_content)
        print(f"Created JSON: {json_file}")
    else:
        print(f"JSON already exists: {json_file}")

    # Create MD if not exists
    if not os.path.exists(md_file):
        md_content = markdown_template.format(node_name=node_name, node_name_lower=node_name_lower)
        with open(md_file, 'w') as f:
            f.write(md_content)
        print(f"Created MD: {md_file}")
    else:
        print(f"MD already exists: {md_file}")

print("Done.")