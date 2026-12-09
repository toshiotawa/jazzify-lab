#!/usr/bin/env ruby
# frozen_string_literal: true

require 'pathname'
require 'xcodeproj'

IOS_DIR = File.expand_path('..', __dir__)
PROJ_PATH = File.join(IOS_DIR, 'Jazzify.xcodeproj')
SCHEMES_DIR = File.join(PROJ_PATH, 'xcshareddata', 'xcschemes')

project = Xcodeproj::Project.open(PROJ_PATH)

app_target = project.targets.find { |t| t.name == 'Jazzify' }
raise 'Jazzify target not found' unless app_target

# 1. Ensure QAHarness.swift and QAHarnessRootView.swift are in Jazzify/App group and Jazzify target.
app_group = project.main_group.find_subpath('Jazzify/App', false)
raise 'Jazzify/App group not found' unless app_group

%w[QAHarness.swift QAHarnessRootView.swift].each do |filename|
  file_ref = app_group.files.find { |f| f.path == filename } || app_group.new_file(filename)
  unless app_target.source_build_phase.files_references.include?(file_ref)
    app_target.source_build_phase.add_file_reference(file_ref)
  end
end

# 2. Ensure JazzifyUITests group exists and includes all Swift files under ios/JazzifyUITests.
ui_group = project.main_group.children.find { |g| g.isa == 'PBXGroup' && g.path == 'JazzifyUITests' }
ui_group ||= project.main_group.new_group('JazzifyUITests', 'JazzifyUITests')

ui_dir = File.join(IOS_DIR, 'JazzifyUITests')
ui_swift_files = Dir.glob(File.join(ui_dir, '*.swift')).sort.map { |p| File.basename(p) }
ui_file_refs = ui_swift_files.map do |filename|
  ui_group.files.find { |f| f.path == filename } || ui_group.new_file(filename)
end

# 3. Ensure JazzifyUITests UI testing target exists and is configured.
ui_target = project.targets.find { |t| t.name == 'JazzifyUITests' }
unless ui_target
  ui_target = project.new_target(:ui_test_bundle, 'JazzifyUITests', :ios, '16.0')
end

ui_target.frameworks_build_phase.files.to_a.each do |build_file|
  ref = build_file.file_ref
  next unless ref && ref.path&.include?('Foundation.framework')

  ui_target.frameworks_build_phase.remove_build_file(build_file)
  still_used = project.targets.any? do |target|
    target.frameworks_build_phase.files_references.include?(ref)
  end
  ref.remove_from_project unless still_used
end

ui_target.build_configuration_list.default_configuration_name = 'Debug'
ui_target.build_configurations.each do |config|
  settings = config.build_settings
  settings.delete('CLANG_ENABLE_OBJC_WEAK')
  settings['DEVELOPMENT_TEAM'] = ''
  settings['GENERATE_INFOPLIST_FILE'] = 'YES'
  settings['LD_RUNPATH_SEARCH_PATHS'] = [
    '$(inherited)',
    '@executable_path/Frameworks',
    '@loader_path/Frameworks'
  ]
  settings['PRODUCT_BUNDLE_IDENTIFIER'] = 'jp.jazzify.app.uitests'
  settings['SDKROOT'] = 'iphoneos'
  settings['TARGETED_DEVICE_FAMILY'] = '1,2'
  settings['TEST_TARGET_NAME'] = 'Jazzify'
  settings['SWIFT_VERSION'] = '5.9'
end

ui_file_refs.each do |file_ref|
  unless ui_target.source_build_phase.files_references.include?(file_ref)
    ui_target.source_build_phase.add_file_reference(file_ref)
  end
end

unless ui_target.dependencies.any? { |d| d.target == app_target }
  ui_target.add_dependency(app_target)
end

attrs = project.root_object.attributes['TargetAttributes'] ||= {}
attrs[ui_target.uuid] ||= {}
attrs[ui_target.uuid]['CreatedOnToolsVersion'] = '15.0'
attrs[ui_target.uuid]['DevelopmentTeam'] = ''
attrs[ui_target.uuid]['TestTargetID'] = app_target.uuid

project.save

# 4. Ensure Jazzify.xcscheme includes JazzifyUITests in BuildAction and TestAction.
jazzify_scheme_path = File.join(SCHEMES_DIR, 'Jazzify.xcscheme')
jazzify_scheme = Xcodeproj::XCScheme.new(jazzify_scheme_path)

build_entries = jazzify_scheme.build_action.entries
unless build_entries.any? { |e| e.buildable_references.any? { |r| r.target_name == 'JazzifyUITests' } }
  entry = Xcodeproj::XCScheme::BuildAction::Entry.new(ui_target)
  entry.build_for_testing = true
  entry.build_for_running = false
  entry.build_for_profiling = false
  entry.build_for_archiving = false
  entry.build_for_analyzing = false
  jazzify_scheme.build_action.add_entry(entry)
end

testables = jazzify_scheme.test_action.testables
unless testables.any? { |t| t.buildable_references.any? { |r| r.target_name == 'JazzifyUITests' } }
  testable = Xcodeproj::XCScheme::TestAction::TestableReference.new(ui_target)
  testable.skipped = false
  jazzify_scheme.test_action.add_testable(testable)
end
jazzify_scheme.save_as(PROJ_PATH, 'Jazzify', true)

# 5. Ensure dedicated shared scheme JazzifyUITests.xcscheme exists.
ui_scheme = Xcodeproj::XCScheme.new
ui_scheme.configure_with_targets(app_target, ui_target, launch_target: true)
ui_scheme.test_action.should_use_launch_scheme_args_env = true
ui_scheme.save_as(PROJ_PATH, 'JazzifyUITests', true)

puts "Updated #{PROJ_PATH} and schemes for JazzifyUITests."
