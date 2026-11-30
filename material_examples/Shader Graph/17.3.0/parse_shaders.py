#!/usr/bin/env python3
"""
Script to parse Unity Shader Graph files and extract node information.
Generates a CSV file with shader names, nodes, and descriptions.
"""

import json
import os
import csv
from pathlib import Path
from typing import Dict, List, Tuple

def find_shader_files(root_dir: str) -> List[str]:
    """Find all shader graph files in the directory."""
    shader_files = []
    for root, dirs, files in os.walk(root_dir):
        for file in files:
            if file.endswith('.shadergraph') or file.endswith('.shadersubgraph'):
                shader_files.append(os.path.join(root, file))
    return shader_files

def parse_shader_file(filepath: str) -> Tuple[str, List[Dict], List[Dict]]:
    """Parse a shader file and extract node information."""
    with open(filepath, 'r', encoding='utf-8') as f:
        content = f.read()
    
    nodes = []
    sticky_notes = {}
    shader_name = os.path.basename(filepath)
    shader_path = filepath
    
    try:
        lines = content.split('\n')
        json_objects = []
        current_obj = []
        brace_count = 0
        in_object = False
        
        for line in lines:
            for char in line:
                if char == '{':
                    if brace_count == 0:
                        in_object = True
                    brace_count += 1
                elif char == '}':
                    brace_count -= 1
                
                if in_object:
                    current_obj.append(char)
                
                if brace_count == 0 and in_object:
                    json_objects.append(''.join(current_obj))
                    current_obj = []
                    in_object = False
        
        for obj_str in json_objects:
            if not obj_str.strip():
                continue
            try:
                obj = json.loads(obj_str)
                
                # Check if this is the main graph data
                if obj.get('m_Type') == 'UnityEditor.ShaderGraph.GraphData':
                    if 'm_Nodes' in obj:
                        for node_ref in obj.get('m_Nodes', []):
                            nodes.append({'id': node_ref.get('m_Id', ''), 'type': 'ref'})
                    
                    if 'm_Path' in obj:
                        path = obj.get('m_Path', '')
                        if path:
                            shader_path = f"{path}/{os.path.basename(filepath)}"
                
                # Look for all objects with m_ObjectId
                if 'm_ObjectId' in obj:
                    obj_id = obj.get('m_ObjectId', '')
                    node_type = obj.get('m_Type', '')
                    node_name = obj.get('m_Name', '')
                    
                    # Clean up type name
                    clean_type = node_type.replace('UnityEditor.ShaderGraph.', '') if node_type else ''
                    
                    # Check for sticky notes (descriptions)
                    if 'StickyNoteData' in node_type:
                        title = obj.get('m_Title', '')
                        content_text = obj.get('m_Content', '')
                        sticky_notes[obj_id] = {'title': title, 'content': content_text}
                        nodes.append({
                            'id': obj_id,
                            'type': clean_type,
                            'name': node_name,
                            'title': title,
                            'description': content_text
                        })
                    elif clean_type and node_name:
                        # Check if this node has a sticky note description (by proximity or title)
                        desc_info = sticky_notes.get(obj_id, {})
                        nodes.append({
                            'id': obj_id,
                            'type': clean_type,
                            'name': node_name,
                            'title': desc_info.get('title', ''),
                            'description': desc_info.get('content', '')
                        })
                        
            except json.JSONDecodeError:
                continue
    
    except Exception as e:
        print(f"Error parsing {filepath}: {e}")
    
    return shader_path, nodes, list(sticky_notes.values())

def generate_csv(shader_data: List[Dict], output_file: str):
    """Generate CSV file from shader data."""
    with open(output_file, 'w', newline='', encoding='utf-8') as f:
        writer = csv.writer(f)
        writer.writerow(['Shader Name', 'Shader Path', 'Node Type', 'Node Name', 'Description/Notes'])
        
        for shader in shader_data:
            shader_name = shader['name']
            shader_path = shader['path']
            
            if not shader['nodes']:
                writer.writerow([shader_name, shader_path, '', '', ''])
                continue
            
            # Get unique nodes
            seen_nodes = set()
            for node in shader['nodes']:
                node_type = node.get('type', '')
                if node_type == 'ref':
                    continue
                    
                node_type_clean = node_type.replace('UnityEditor.ShaderGraph.', '')
                node_name = node.get('name', '')
                
                # Create unique key
                node_key = (node_type_clean, node_name)
                if node_key in seen_nodes:
                    continue
                seen_nodes.add(node_key)
                
                # Get description from sticky notes if available
                description = node.get('description', '')
                if not description and node.get('title'):
                    description = node.get('title', '')
                
                writer.writerow([
                    shader_name,
                    shader_path,
                    node_type_clean,
                    node_name,
                    description
                ])

def main():
    root_dir = '/Users/nigelmorris/Documents/GitHub/blender_to_unity_shader_converter/material_examples/Shader Graph/17.3.0'
    output_file = 'shader_nodes_inventory.csv'
    
    print(f"Searching for shader files in {root_dir}...")
    shader_files = find_shader_files(root_dir)
    print(f"Found {len(shader_files)} shader files")
    
    shader_data = []
    
    for i, filepath in enumerate(shader_files):
        if (i + 1) % 20 == 0:
            print(f"Processing shader {i + 1}/{len(shader_files)}...")
        
        path, nodes, notes = parse_shader_file(filepath)
        
        # Get just the filename for display
        name = os.path.basename(filepath)
        
        shader_data.append({
            'name': name,
            'path': path,
            'nodes': nodes,
            'notes': notes
        })
    
    print(f"Generating CSV file: {output_file}")
    generate_csv(shader_data, output_file)
    print(f"Done! CSV file saved as {output_file}")
    
    # Print summary
    print("\n=== Summary ===")
    print(f"Total shaders processed: {len(shader_data)}")
    
    # Count total nodes
    total_nodes = sum(len(s['nodes']) for s in shader_data)
    print(f"Total nodes found: {total_nodes}")
    
    # Count shaders with descriptions
    shaders_with_notes = sum(1 for s in shader_data if s['notes'])
    print(f"Shaders with sticky notes: {shaders_with_notes}")

if __name__ == '__main__':
    main()
